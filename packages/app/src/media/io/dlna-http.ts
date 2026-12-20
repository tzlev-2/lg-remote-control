import { request } from 'node:http';
import { nodePorts, UnreachableError, type HttpPort, type HttpRequest } from 'dlna.js';
import { isPrivateIp } from '../../tvs/index.ts';

// Some LG TVs advertise both their description and SOAP services on 1723.
// Fetch rejects this port before connecting. Only handle these LAN requests
// here, without following redirects or changing fetch for other traffic.
export const dlnaHttp: HttpPort = async (input: HttpRequest) => {
  const { url, method, headers, body, signal, timeout } = input;
  const target = new URL(url);
  if (target.protocol !== 'http:' || target.port !== '1723' || !isPrivateIp(target.hostname) || target.username || target.password) {
    return nodePorts.http(input);
  }

  const limit = AbortSignal.timeout(timeout);
  try {
    return await new Promise<{ status: number; text: string }>((resolve, reject) => {
      const req = request(url, {
        method, headers, signal: signal ? AbortSignal.any([signal, limit]) : limit
      }, (res) => {
        let text = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { text += chunk; });
        res.on('error', reject);
        res.on('end', () => resolve({ status: res.statusCode ?? 0, text }));
      });
      req.on('error', reject);
      if (body === undefined) req.end();
      else req.end(body);
    });
  } catch (error) {
    signal?.throwIfAborted();
    throw new UnreachableError(limit.aborted ? `No answer from ${url}` : `Could not reach ${url}`, { cause: error });
  }
};
