import { tvTabs, type TvTab } from 'app/contract';

export const match = (param: string): param is Exclude<TvTab, 'remote'> =>
  tvTabs.some((tab) => tab !== 'remote' && tab === param);
