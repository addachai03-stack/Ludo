/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 *
 * Root Router for LUDO MASTER & JOMY OWNER ADMIN
 * Strict User / Admin Separation:
 * - `/` (Default): Public LUDO MASTER Game, Register/Login & Daily Claim ONLY (Zero admin/controller links)
 * - `/jomy-admin` or `/?portal=jomy-admin`: Private JOMY Super Admin Portal
 * - `/admin` or `/?portal=admin`: Delegated Staff Admin Portal
 * - `/controller` or `/user`: Customer & User Account Portal
 * - `/?room=<CODE>&role=receiver`: Direct Receiver Pairing Link
 */

import React, { useState, useEffect } from 'react';
import { PublicLudoApp } from './components/PublicLudoApp';
import { CustomerControllerPortal } from './components/CustomerControllerPortal';
import { JomySuperAdminPortal } from './components/JomySuperAdminPortal';
import { JomyProductPage } from './components/JomyProductPage';
import { ControllerWorkspace } from './components/ControllerWorkspace';

type ExperienceRoute =
  | 'PUBLIC_GAME'
  | 'JOMY_PRODUCT'
  | 'CUSTOMER_CONTROLLER'
  | 'STAFF_ADMIN'
  | 'JOMY_ADMIN'
  | 'DIRECT_RECEIVER';

function resolveCurrentRoute(): ExperienceRoute {
  if (typeof window === 'undefined') return 'PUBLIC_GAME';
  const pathname = window.location.pathname.toLowerCase();
  const hash = window.location.hash.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const portal = (params.get('portal') || '').toLowerCase();

  if (
    pathname.startsWith('/jomy-admin') ||
    pathname.startsWith('/super-admin') ||
    pathname.startsWith('/admin-login') ||
    pathname.startsWith('/owner-login') ||
    pathname.startsWith('/jomy-login') ||
    hash.startsWith('#/jomy-admin') ||
    hash.startsWith('#/admin-login') ||
    portal === 'jomy-admin' ||
    portal === 'super-admin' ||
    portal === 'admin-login' ||
    portal === 'owner-login'
  ) {
    return 'JOMY_ADMIN';
  }
  if (
    pathname.startsWith('/admin') ||
    pathname.startsWith('/staff-admin') ||
    hash.startsWith('#/admin') ||
    portal === 'admin' ||
    portal === 'staff-admin'
  ) {
    return 'STAFF_ADMIN';
  }
  if (
    pathname.startsWith('/jomy-product') ||
    pathname.startsWith('/product') ||
    pathname.startsWith('/jomy-controller') ||
    portal === 'jomy-product' ||
    portal === 'product'
  ) {
    return 'JOMY_PRODUCT';
  }
  if (
    pathname.startsWith('/controller') ||
    pathname.startsWith('/user') ||
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    portal === 'controller' ||
    portal === 'user' ||
    portal === 'login' ||
    portal === 'register'
  ) {
    return 'CUSTOMER_CONTROLLER';
  }
  if ((params.get('room') || params.get('code')) && params.get('role') === 'receiver') {
    return 'DIRECT_RECEIVER';
  }
  return 'PUBLIC_GAME';
}

export default function App() {
  const [route, setRoute] = useState<ExperienceRoute>(() => resolveCurrentRoute());

  const navigateToRoute = (nextRoute: ExperienceRoute, path: string) => {
    try {
      window.history.pushState({}, '', path);
    } catch {
      // ignore
    }
    setRoute(nextRoute);
  };

  useEffect(() => {
    const onPopState = () => setRoute(resolveCurrentRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  if (route === 'DIRECT_RECEIVER') {
    return (
      <div className="min-h-screen bg-[#FAF6EE] flex items-center justify-center p-3">
        <ControllerWorkspace />
      </div>
    );
  }

  // Strict Public User Isolation: `/` renders ONLY the classic Public Ludo Game experience
  // with zero admin bars, controller links, or management references.
  // If an authenticated Admin signs in, server-side role-based routing sends them directly to Admin.
  if (route === 'PUBLIC_GAME') {
    return (
      <PublicLudoApp
        onNavigateToAdmin={() => navigateToRoute('JOMY_ADMIN', '/jomy-admin')}
        onNavigateToStaffAdmin={() => navigateToRoute('STAFF_ADMIN', '/admin')}
      />
    );
  }

  if (route === 'JOMY_ADMIN') {
    return (
      <JomySuperAdminPortal
        portalMode="SUPER_ADMIN"
        onNavigateToUserPortal={() => navigateToRoute('PUBLIC_GAME', '/')}
        onNavigateToSuperAdmin={() => navigateToRoute('JOMY_ADMIN', '/jomy-admin')}
        onNavigateToStaffAdmin={() => navigateToRoute('STAFF_ADMIN', '/admin')}
      />
    );
  }

  if (route === 'STAFF_ADMIN') {
    return (
      <JomySuperAdminPortal
        portalMode="STAFF_ADMIN"
        onNavigateToUserPortal={() => navigateToRoute('PUBLIC_GAME', '/')}
        onNavigateToSuperAdmin={() => navigateToRoute('JOMY_ADMIN', '/jomy-admin')}
        onNavigateToStaffAdmin={() => navigateToRoute('STAFF_ADMIN', '/admin')}
      />
    );
  }

  if (route === 'JOMY_PRODUCT') {
    return <JomyProductPage />;
  }

  return (
    <CustomerControllerPortal
      onNavigateToGame={() => navigateToRoute('PUBLIC_GAME', '/')}
      onNavigateToAdmin={() => navigateToRoute('JOMY_ADMIN', '/jomy-admin')}
      onNavigateToStaffAdmin={() => navigateToRoute('STAFF_ADMIN', '/admin')}
    />
  );
}
