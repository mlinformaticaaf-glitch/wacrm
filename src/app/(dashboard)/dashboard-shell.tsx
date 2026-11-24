'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { AuthProvider, useAuth } from '@/hooks/use-auth';
import { BusinessConfigProvider, useBusinessConfig } from '@/hooks/use-business-config';
import { Sidebar } from '@/components/layout/sidebar';
import { Header } from '@/components/layout/header';
import { MobileBottomNav } from '@/components/layout/mobile-bottom-nav';
import { PresenceHeartbeat } from '@/components/presence/presence-heartbeat';
import { useTotalUnread } from '@/hooks/use-total-unread';
import { moduleForPath } from '@/lib/business-modules';

// Auth-gated dashboard shell. Extracted from the layout so the layout
// itself can stay a server component and export metadata (noindex) —
// client components can't export Next's metadata object.

function DashboardShellInner({ children }: { children: React.ReactNode }) {
  const { user, loading, sessionError } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !sessionError && !user) {
      router.push('/login');
    }
  }, [user, loading, sessionError, router]);

  if (loading) {
    return (
      <div className="bg-background flex h-screen items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="border-primary h-8 w-8 animate-spin rounded-full border-2 border-t-transparent" />
          <p className="text-muted-foreground text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  if (sessionError) return (
    <div role="alert" className="bg-background flex h-screen items-center justify-center p-6 text-center">
      <div className="space-y-3"><p className="text-sm text-foreground">Não foi possível verificar sua sessão. Confira sua conexão e tente novamente.</p><button type="button" className="rounded-lg bg-primary px-4 py-2 text-sm text-primary-foreground" onClick={() => window.location.reload()}>Tentar novamente</button></div>
    </div>
  );

  if (!user) return null;

  return <AuthenticatedDashboard>{children}</AuthenticatedDashboard>;
}

function AuthenticatedDashboard({ children }: { children: React.ReactNode }) {
  // One realtime subscription feeds both navigation surfaces. Mounting the
  // same hook in the desktop sidebar and mobile bar created two callbacks on
  // the same Supabase channel and crashed the authenticated app.
  const totalUnread = useTotalUnread();
  // Sidebar drawer state — only used on mobile. On lg+ the sidebar is
  // always visible and this stays at `false` (ignored by the component).
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);

  return (
    <div className="bg-background flex h-dvh min-h-0 overflow-hidden">
      {/* Reports this tab's online/away presence once we know a user is
          signed in. Headless — renders nothing. */}
      <PresenceHeartbeat />
      <Sidebar
        open={sidebarOpen}
        onClose={closeSidebar}
        totalUnread={totalUnread}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onOpenSidebar={() => setSidebarOpen(true)} />
        {/* Thinner horizontal padding on mobile so cards have room to breathe. */}
        <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
          <ModulePageAccess>{children}</ModulePageAccess>
        </main>
        <MobileBottomNav
          onOpenMenu={() => setSidebarOpen(true)}
          unread={totalUnread}
        />
      </div>
    </div>
  );
}

function ModulePageAccess({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { enabled, modules, loading } = useBusinessConfig();
  const { canEditSettings } = useAuth();
  const t = useTranslations('Settings.modules');
  const requiredModule =
    moduleForPath(pathname) ??
    modules.find(
      (module) =>
        !module.is_core &&
        module.routes.some((route) => pathname === route || pathname.startsWith(`${route}/`)),
    )?.key;

  if (!requiredModule) return children;
  if (loading) {
    return <p className="text-sm text-muted-foreground">{t('loading')}</p>;
  }
  if (enabled.includes(requiredModule)) return children;

  return (
    <section className="mx-auto max-w-xl rounded-xl border border-border bg-card p-6 text-center">
      <h1 className="text-lg font-semibold">{t('disabledPageTitle')}</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('disabledPageDescription')}
      </p>
      {canEditSettings && (
        <Link className="mt-4 inline-flex text-sm font-medium text-primary hover:underline" href="/settings?tab=modules">
          {t('manageModules')}
        </Link>
      )}
    </section>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <BusinessConfigProvider><DashboardShellInner>{children}</DashboardShellInner></BusinessConfigProvider>
    </AuthProvider>
  );
}
