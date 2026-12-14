// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces
declare global {
  namespace App {
    interface PageState {
      returnTo?: string;
      chooseTv?: boolean;
    }
  }
}

export {};
