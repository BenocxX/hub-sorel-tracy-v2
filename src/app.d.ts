// See https://svelte.dev/docs/kit/types#app.d.ts

import type { Breadcrumb } from '$lib/client/components/structure/breadcrumb';
import type { Session, User } from '$lib/common/types/prisma-types';

// for information about these interfaces
declare global {
  namespace App {
    interface Locals {
      user?: User<{ discordUser: true; student: true; teacher: true }> | null;
      session?: Session<{ oauthToken: true; user: NonNullable<Locals['user']> }> | null;
    }

    interface PageData {
      user: App.Locals['user'];
      breadcrumbs?: Breadcrumb[];
    }
  }

  interface Window {
    /** État de l'intro de la page d'accueil (voir hero-intro.svelte) */
    hubIntro?: 'checked' | 'mounted';
  }
}

declare module '@tanstack/table-core' {
  interface ColumnMeta<TData extends RowData, TValue> {
    frenchName: string;
    class?: string;

    // Source: https://github.com/TanStack/table/discussions/3192#discussioncomment-8419949
    width?: string;
    minWidth?: string;
  }
}

export {};
