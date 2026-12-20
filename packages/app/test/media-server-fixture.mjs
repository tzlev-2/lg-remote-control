import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { on, once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';

const group = '239.255.255.250';
const port = 1900;
const mediaServer = 'urn:schemas-upnp-org:device:MediaServer:1';
const mediaRenderer = 'urn:schemas-upnp-org:device:MediaRenderer:1';

async function bind(socket, port, address) {
  const ready = once(socket, 'listening');
  socket.bind(port, address);
  await ready;
}

function closeSocket(socket) {
  return new Promise((resolve) => socket.close(resolve));
}

async function verifyMulticast(listener, address) {
  const probe = createSocket('udp4');
  try {
    await bind(probe, 0, address);
    probe.setMulticastInterface(address);
    probe.setMulticastLoopback(true);
    probe.setMulticastTTL(1);
    // This is a private test payload, so other SSDP devices will ignore it.
    const token = Buffer.from(`entry-smoke ${randomUUID()}`);
    const signal = AbortSignal.timeout(1000);
    const probePort = probe.address().port;
    const packets = on(listener, 'message', { signal });
    try {
      await new Promise((resolve, reject) => {
        probe.send(token, port, group, (error) => error ? reject(error) : resolve());
      });
      for await (const [packet, remote] of packets) {
        if (remote.address === address && remote.port === probePort && packet.equals(token)) return;
      }
    } finally {
      await packets.return();
    }
  } finally {
    await closeSocket(probe);
  }
}

async function listenForSearches(addresses) {
  const failures = [];
  for (const address of addresses) {
    const socket = createSocket({ type: 'udp4', reuseAddr: true });
    try {
      await bind(socket, port, '0.0.0.0');
      socket.addMembership(group, address);
      // Winsock applies multicast loopback on receive. POSIX applies it on send.
      socket.setMulticastLoopback(true);
      await verifyMulticast(socket, address);
      return { socket, address };
    } catch (error) {
      failures.push(error.code ?? error.name);
      await closeSocket(socket);
    }
  }
  throw new Error(`The DLNA smoke fixture could not receive local SSDP multicast on a non-internal private IPv4 interface. Probe errors: ${failures.join(', ') || 'no candidates'}.`);
}

export async function startMediaServer(addresses, lgDlna = false) {
  const uuid = randomUUID();
  const id = `uuid:${uuid}`;
  const renderer = `uuid:${randomUUID()}`;
  const name = `Smoke Media Server ${uuid}`;
  const descriptionPath = `/${uuid}/description.xml`;
  const description = `<?xml version="1.0"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <specVersion><major>1</major><minor>0</minor></specVersion>
  <device>
    <deviceType>${mediaServer}</deviceType>
    <friendlyName>${name}</friendlyName>
    <manufacturer>Smoke Test</manufacturer>
    <modelName>Media Server Fixture</modelName>
    <UDN>${id}</UDN>
    <serviceList>
      <service>
        <serviceType>urn:schemas-upnp-org:service:ContentDirectory:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:ContentDirectory</serviceId>
        <SCPDURL>/content-directory.xml</SCPDURL>
        <controlURL>/content-directory/control</controlURL>
        <eventSubURL>/content-directory/events</eventSubURL>
      </service>
    </serviceList>
    <deviceList><device>
      <deviceType>${mediaRenderer}</deviceType>
      <friendlyName>Smoke Player</friendlyName>
      <UDN>${renderer}</UDN>
      <serviceList><service>
        <serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType>
        <serviceId>urn:upnp-org:serviceId:AVTransport</serviceId>
        <controlURL>/transport/control</controlURL>
      </service></serviceList>
    </device></deviceList>
  </device>
</root>`;
  const { socket, address } = await listenForSearches(addresses);
  let searches = 0;
  let descriptions = 0;
  let udpError;
  let playing = false;
  let uri = '';
  const http = createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/transport/control') {
      const action = request.headers.soapaction?.split('#').at(-1)?.replaceAll('"', '');
      let body = '';
      request.setEncoding('utf8');
      request.on('data', (chunk) => { body += chunk; });
      request.once('end', () => {
        if (action === 'SetAVTransportURI') uri = body.match(/<CurrentURI>([^<]*)</)?.[1] ?? '';
        if (action === 'Play' || action === 'Stop') playing = action === 'Play';
        const values = action === 'GetTransportInfo' ? `<CurrentTransportState>${playing ? 'PLAYING' : 'STOPPED'}</CurrentTransportState>`
          : action === 'GetPositionInfo' ? `<TrackURI>${uri}</TrackURI><RelTime>00:00:02</RelTime><TrackDuration>00:03:00</TrackDuration>` : '';
        response.writeHead(200, { 'content-type': 'text/xml; charset=utf-8' }).end(
          `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:${action}Response xmlns:u="urn:schemas-upnp-org:service:AVTransport:1">${values}</u:${action}Response></s:Body></s:Envelope>`);
      });
      return;
    }
    if (request.method === 'POST' && request.url === '/content-directory/control') {
      request.resume();
      const items = Array.from({ length: 13 }, (_, i) =>
        `<item id="i${i}" parentID="0"><dc:title>Song ${i}</dc:title><upnp:class>object.item.audioItem</upnp:class><res protocolInfo="http-get:*:audio/mpeg:*">http://192.0.2.1/${i}.mp3</res></item>`).join('');
      const result = `<DIDL-Lite xmlns:dc="a" xmlns:upnp="b">${items}</DIDL-Lite>`.replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      response.writeHead(200, { 'content-type': 'text/xml; charset=utf-8' }).end(
        `<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><u:BrowseResponse xmlns:u="urn:schemas-upnp-org:service:ContentDirectory:1"><Result>${result}</Result><NumberReturned>13</NumberReturned><TotalMatches>13</TotalMatches><UpdateID>1</UpdateID></u:BrowseResponse></s:Body></s:Envelope>`);
      return;
    }
    if (request.method !== 'GET' || request.url !== descriptionPath) {
      response.writeHead(404).end();
      return;
    }
    descriptions++;
    response.writeHead(200, { 'content-type': 'text/xml; charset=utf-8' }).end(description);
  });
  const close = async () => {
    await Promise.all([
      closeSocket(socket),
      new Promise((resolve) => {
        http.close(resolve);
        http.closeAllConnections();
      })
    ]);
  };
  socket.on('error', (error) => { udpError = error.code ?? error.name; });
  try {
    // Use --lg-dlna in an isolated test network to reproduce the LG port for both GET and SOAP.
    const host = lgDlna ? address : '127.0.0.1';
    const ready = once(http, 'listening');
    http.listen(lgDlna ? 1723 : 0, host);
    await ready;
    const location = `http://${host}:${http.address().port}${descriptionPath}`;
    const reply = (type, udn) => Buffer.from([
      'HTTP/1.1 200 OK',
      'CACHE-CONTROL: max-age=120',
      'EXT:',
      `LOCATION: ${location}`,
      'SERVER: Node.js UPnP/1.0 EntrySmoke/1.0',
      `ST: ${type}`,
      `USN: ${udn}::${type}`,
      '',
      ''
    ].join('\r\n'));
    socket.on('message', (packet, remote) => {
      if (remote.address !== address) return;
      const request = packet.toString('utf8');
      if (!/^M-SEARCH \* HTTP\/1\.1\r?\n/i.test(request)) return;
      const target = /^ST:[ \t]*([^\r\n]+)/im.exec(request)?.[1].trim().toLowerCase();
      for (const [type, udn] of [[mediaRenderer, renderer], [mediaServer, id]]) {
        if (target !== type.toLowerCase() && target !== 'ssdp:all') continue;
        searches++;
        socket.send(reply(type, udn), remote.port, remote.address, (error) => {
          if (error) udpError = error.code ?? error.name;
        });
      }
    });
    return {
      address,
      id,
      renderer,
      get playing() { return playing && uri; },
      close,
      async waitForDiscovery(base) {
        const signal = AbortSignal.timeout(12_000);
        try {
          while (!signal.aborted) {
            const response = await fetch(`${base}/api/media`, { signal });
            assert.equal(response.status, 200);
            const media = await response.json();
            assert.ok(Array.isArray(media), 'The media route must return an array.');
            if (media.some((server) => server?.id === id && server.name === name)) {
              assert.ok(descriptions > 0, 'The app must fetch the fixture description.');
              return;
            }
            await delay(100, undefined, { signal });
          }
        } catch (error) {
          if (!signal.aborted) throw error;
        }
        throw new Error(`GET /api/media did not discover the SSDP fixture. M-SEARCH packets: ${searches}, description GETs: ${descriptions}, UDP error: ${udpError ?? 'none'}.`);
      }
    };
  } catch (error) {
    await close();
    throw error;
  }
}
