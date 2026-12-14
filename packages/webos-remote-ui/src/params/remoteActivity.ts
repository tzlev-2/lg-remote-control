import { remoteActivities, type RemoteActivity } from 'app/contract';

export const match = (param: string): param is RemoteActivity => remoteActivities.some((activity) => activity === param);
