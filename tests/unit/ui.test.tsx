// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import type { MenovaBridge, SaveCafeProfileInput, UpdateSettingsBatchInput } from '@/types/ipc';
import type { AppSetting, CafeProfile, DashboardPosSummary, SystemHealthInfo } from '@/types/models';
import { SIDEBAR_NAV_ITEMS } from '@/utils/constants';

function createMockBridge(initialCafe: CafeProfile): MenovaBridge {
  let cafeState = { ...initialCafe };
  let settingsState: AppSetting[] = [
    {
      key: 'business.date_format',
      value: 'DD/MM/YYYY',
      category: 'business',
      description: 'Display date format',
      updatedAt: '2026-12-16T00:00:00.000Z'
    },
    {
      key: 'tax.enabled',
      value: 'false',
      category: 'tax',
      description: 'Tax toggle',
      updatedAt: '2026-12-16T00:00:00.000Z'
    }
  ];

  const health: SystemHealthInfo = {
    appName: 'Menova Local',
    appVersion: '0.1.0',
    phase: 'Phase 2 — Core POS & Customer Dues',
    nodeVersion: '26.8.1',
    electronVersion: '45.7.0',
    chromiumVersion: '140.0.0',
    platform: 'win32',
    arch: 'x64',
    osRelease: '10.0.19045',
    totalMemoryMb: 4096,
    freeMemoryMb: 2048,
    databasePath: 'C:\\Users\\Cafe\\AppData\\Roaming\\Menova Local\\data\\menova.db',
    databaseSizeBytes: 32768,
    walMode: true,
    foreignKeysEnabled: true,
    integrityOk: true,
    migrationsApplied: 2,
    migrationNames: ['v0001 (abcd1234)', 'v0002 (ef567890)'],
    logFilePath: 'C:\\Users\\Cafe\\AppData\\Roaming\\Menova Local\\logs\\menova-2026-12-16.log',
    windowsSupportNotice: 'Windows 10 standard support has ended.'
  };

  const emptySummary: DashboardPosSummary = {
    todayDateIst: '2026-12-16',
    todayGrossSalesPaise: 0,
    todayNetSalesPaise: 0,
    todayOrdersCount: 0,
    todayAverageOrderPaise: 0,
    todayCashCollectedPaise: 0,
    todayUpiCollectedPaise: 0,
    todayExpensesPaise: 0,
    todayEstimatedGrossProfitPaise: 0,
    totalOutstandingDuesPaise: 0,
    occupiedTablesCount: 0,
    totalActiveTablesCount: 0,
    lowStockIngredientsCount: 0,
    lowStockIngredients: [],
    outOfStockIngredientsCount: 0,
    outOfStockIngredients: [],
    topSellingItems: [],
    recentDailySales: [],
    recentOrders: []
  };

  return {
    app: {
      getHealth: vi.fn(async () => ({ ok: true as const, data: health }))
    },
    cafe: {
      getProfile: vi.fn(async () => ({ ok: true as const, data: cafeState })),
      saveProfile: vi.fn(async (input: SaveCafeProfileInput) => {
        cafeState = {
          ...cafeState,
          name: input.name,
          tagline: input.tagline ?? '',
          address: input.address,
          city: input.city ?? '',
          state: input.state ?? '',
          postalCode: input.postalCode ?? '',
          phone: input.phone,
          email: input.email ?? '',
          gstin: input.gstin ?? '',
          logoDataUrl: input.logoDataUrl ?? null,
          receiptHeader: input.receiptHeader ?? '',
          receiptFooter: input.receiptFooter ?? 'Thank you for visiting!',
          isInitialized: true,
          updatedAt: new Date().toISOString()
        };
        return { ok: true as const, data: cafeState };
      })
    },
    settings: {
      getAll: vi.fn(async () => ({ ok: true as const, data: settingsState })),
      updateBatch: vi.fn(async ({ items }: UpdateSettingsBatchInput) => {
        settingsState = settingsState.map((existing) => {
          const match = items.find((i) => i.key === existing.key);
          return match ? { ...existing, value: match.value } : existing;
        });
        return { ok: true as const, data: settingsState };
      })
    },
    logs: {
      getRecent: vi.fn(async () => ({ ok: true as const, data: [] })),
      reportRendererError: vi.fn(async () => ({ ok: true as const, data: { logged: true as const } }))
    },
    menu: {
      listCategories: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveCategory: vi.fn(),
      archiveCategory: vi.fn(),
      listProducts: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveProduct: vi.fn(),
      toggleAvailability: vi.fn(),
      archiveProduct: vi.fn()
    },
    tables: {
      listHalls: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveHall: vi.fn(),
      archiveHall: vi.fn(),
      listTables: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveTable: vi.fn(),
      setStatus: vi.fn(),
      archiveTable: vi.fn(),
      closeTable: vi.fn()
    },
    customers: {
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      save: vi.fn(),
      getLedger: vi.fn(),
      settleDue: vi.fn()
    },
    orders: {
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      getById: vi.fn(),
      save: vi.fn(),
      recordPayment: vi.fn(),
      updateStatus: vi.fn(),
      transferTable: vi.fn(),
      mergeTables: vi.fn(),
      cancel: vi.fn(),
      refund: vi.fn(),
      getDashboardSummary: vi.fn(async () => ({ ok: true as const, data: emptySummary }))
    },
    kitchen: {
      listTickets: vi.fn(async () => ({ ok: true as const, data: [] })),
      getByOrder: vi.fn(async () => ({ ok: true as const, data: [] })),
      createTicket: vi.fn(),
      updateStatus: vi.fn(),
      cancelTicket: vi.fn(),
      cancelItem: vi.fn(),
      recordReprint: vi.fn()
    },
    inventory: {
      listIngredients: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveIngredient: vi.fn(),
      archiveIngredient: vi.fn(),
      adjustStock: vi.fn(),
      listMovements: vi.fn(async () => ({ ok: true as const, data: [] })),
      listRecipes: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveRecipe: vi.fn(),
      deactivateRecipe: vi.fn()
    },
    suppliers: {
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      save: vi.fn(),
      getDetails: vi.fn(),
      recordPayment: vi.fn()
    },
    purchases: {
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      save: vi.fn(),
      confirm: vi.fn(),
      reverse: vi.fn()
    },
    expenses: {
      listCategories: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveCategory: vi.fn(),
      archiveCategory: vi.fn(),
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      save: vi.fn(),
      cancel: vi.fn()
    },
    reports: {
      generate: vi.fn(),
      exportCsv: vi.fn(),
      exportPdf: vi.fn()
    },
    auth: {
      getSession: vi.fn(async () => ({
        ok: true as const,
        data: { hasUsers: false, authenticated: false, currentUser: null, permissions: [] }
      })),
      setupOwner: vi.fn(),
      login: vi.fn(),
      logout: vi.fn(),
      changePassword: vi.fn(),
      listUsers: vi.fn(async () => ({ ok: true as const, data: [] })),
      saveUser: vi.fn(),
      getRolePermissions: vi.fn()
    },
    backups: {
      list: vi.fn(async () => ({ ok: true as const, data: [] })),
      create: vi.fn(),
      chooseFolder: vi.fn(),
      chooseRestoreFile: vi.fn(async () => ({
        ok: true as const,
        data: { file: null, cancelled: true }
      })),
      restore: vi.fn()
    },
    license: {
      getStatus: vi.fn(async () => ({
        ok: true as const,
        data: {
          productId: 'menova-local',
          cafeIdentifier: 'trial-device',
          status: 'trial' as const,
          uiPhase: 'trial_normal' as const,
          trialStartedAt: '2026-12-16T00:00:00.000Z',
          trialEndsAt: '2026-12-23T00:00:00.000Z',
          daysRemaining: 7,
          issuedAt: null,
          expiresAt: null,
          isPerpetual: false,
          signatureVerified: false,
          clockRollbackDetected: false,
          businessOperationsLocked: false,
          machineFingerprint: 'test-fp',
          statusMessage: 'Trial active: 7 day(s) remaining.'
        }
      })),
      activate: vi.fn()
    },
    printing: {
      listPrinters: vi.fn(async () => ({ ok: true as const, data: [] })),
      printOrderReceipt: vi.fn(),
      printKitchenTicket: vi.fn()
    },
    appearance: (() => {
      let current = {
        preference: 'system' as 'light' | 'dark' | 'system',
        resolvedTheme: 'light' as 'light' | 'dark',
        systemPrefersDark: false
      };
      return {
        get: vi.fn(async () => ({ ok: true as const, data: current })),
        set: vi.fn(async (preference: 'light' | 'dark' | 'system') => {
          current = {
            preference,
            resolvedTheme: preference === 'dark' ? 'dark' : 'light',
            systemPrefersDark: false
          };
          return { ok: true as const, data: current };
        }),
        onChange: vi.fn(() => () => {})
      };
    })()
  };
}

describe('Menova Local Desktop UI', () => {
  beforeEach(() => {
    window.menova = createMockBridge({
      id: 'cafe-1',
      name: '',
      tagline: '',
      address: '',
      city: '',
      state: '',
      postalCode: '',
      phone: '',
      email: '',
      gstin: '',
      logoDataUrl: null,
      currencyCode: 'INR',
      currencySymbol: '₹',
      timezone: 'Asia/Kolkata',
      receiptHeader: '',
      receiptFooter: 'Thank you for visiting!',
      isInitialized: false,
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z'
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('renders all 13 required sidebar navigation items and setup callout', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Complete First-Launch Café Setup')).toBeInTheDocument();
    });

    const nav = within(screen.getByRole('navigation', { name: /Main navigation/i }));
    for (const item of SIDEBAR_NAV_ITEMS) {
      expect(nav.getByRole('button', { name: new RegExp(`^${item.label}`, 'i') })).toBeInTheDocument();
    }
    expect(screen.getByText('WAL Active')).toBeInTheDocument();
  });

  it('saves café profile from Settings and reflects initialized state on Dashboard', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Configure Café Profile')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Configure Café Profile'));

    fireEvent.change(screen.getByLabelText(/Café Name/i), {
      target: { value: 'Aroma House' }
    });
    fireEvent.change(screen.getByLabelText(/Street Address/i), {
      target: { value: '14 Station Road' }
    });
    fireEvent.change(screen.getByLabelText(/Phone Number/i), {
      target: { value: '+91 98765 00112' }
    });

    fireEvent.click(screen.getByRole('button', { name: /Save Café Profile/i }));

    await waitFor(() => {
      expect(
        screen.getByText('Café profile saved to local SQLite database.')
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Dashboard$/i }));

    await waitFor(() => {
      expect(screen.getByText('Cafe Configured')).toBeInTheDocument();
      expect(screen.getByText('14 Station Road')).toBeInTheDocument();
    });
  });

  it('renders implemented Expenses module when clicking Expenses in sidebar', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('WAL Active')).toBeInTheDocument();
    });

    const nav = within(screen.getByRole('navigation', { name: /Main navigation/i }));
    fireEvent.click(nav.getByRole('button', { name: /^Expenses/i }));
    await waitFor(() => {
      expect(screen.getByText('Expense Register')).toBeInTheDocument();
    });
  });

  it('blocks transactional POS when license expires while keeping historical Orders and Settings/Backup accessible', async () => {
    window.menova.license.getStatus = vi.fn(async () => ({
      ok: true as const,
      data: {
        productId: 'menova-local',
        cafeIdentifier: 'trial-device',
        status: 'expired' as const,
        uiPhase: 'expired' as const,
        trialStartedAt: '2026-12-01T00:00:00.000Z',
        trialEndsAt: '2026-12-08T00:00:00.000Z',
        daysRemaining: 0,
        issuedAt: null,
        expiresAt: null,
        isPerpetual: false,
        signatureVerified: false,
        clockRollbackDetected: false,
        businessOperationsLocked: true,
        machineFingerprint: 'AABB1122CCDD3344',
        statusMessage: '7-Day Trial has expired. Business operations are locked.'
      }
    }));

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('WAL Active')).toBeInTheDocument();
    });

    const nav = within(screen.getByRole('navigation', { name: /Main navigation/i }));

    // Transactional POS tab must show locked view with activation/export/backup paths
    fireEvent.click(nav.getByRole('button', { name: /^POS/i }));
    await waitFor(() => {
      expect(screen.getByText('Menova Local Trial / License Locked')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Activate License in Settings/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Reports & Export/i })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Backup & Restore/i })).toBeInTheDocument();
    });

    // Historical Orders tab must remain accessible read-only
    fireEvent.click(nav.getByRole('button', { name: /^Orders/i }));
    await waitFor(() => {
      expect(screen.getByText('Orders & Bill History')).toBeInTheDocument();
    });
  });

  it('switches immediately between Light Mode, Dark Mode, and Follow System in Settings -> Appearance', async () => {
    const { ThemeProvider } = await import('@/theme/ThemeProvider');
    const {
      applyInitialThemeSync,
      THEME_PREF_STORAGE_KEY,
      THEME_RESOLVED_STORAGE_KEY
    } = await import('@/theme/themeManager');

    const originalMatchMedia = window.matchMedia;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    let systemDark = true;

    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' ? systemDark : false,
      media: query,
      onchange: null,
      addEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.add(listener);
      },
      removeEventListener: (_event: string, listener: (event: MediaQueryListEvent) => void) => {
        listeners.delete(listener);
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    })) as unknown as typeof window.matchMedia;

    try {
      window.localStorage.clear();
      document.documentElement.classList.remove('dark');

      window.menova.appearance.get = vi.fn(async () => ({
        ok: true as const,
        data: {
          preference: 'system' as const,
          resolvedTheme: 'dark' as const,
          systemPrefersDark: true
        }
      }));

      render(
        <ThemeProvider>
          <App />
        </ThemeProvider>
      );

      const nav = within(screen.getByRole('navigation', { name: /Main navigation/i }));
      fireEvent.click(nav.getByRole('button', { name: /^Settings/i }));

      await waitFor(() => {
        expect(screen.getByRole('tab', { name: /Appearance/i })).toBeInTheDocument();
      });

      fireEvent.click(screen.getByRole('tab', { name: /Appearance/i }));

      await waitFor(() => {
        expect(screen.getByTestId('current-theme-label')).toHaveTextContent('Follow System');
        expect(document.documentElement.classList.contains('dark')).toBe(true);
      });

      // OS transitions to light while Follow System is active
      const { act } = await import('@testing-library/react');
      systemDark = false;
      await act(async () => {
        for (const listener of listeners) {
          listener({ matches: false } as MediaQueryListEvent);
        }
      });

      await waitFor(() => {
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(document.documentElement.dataset.theme).toBe('light');
      });

      // Explicitly switch to Dark Mode
      fireEvent.click(screen.getByTestId('theme-option-dark'));
      await waitFor(() => {
        expect(window.menova.appearance.set).toHaveBeenCalledWith('dark');
        expect(screen.getByTestId('current-theme-label')).toHaveTextContent('Dark Mode');
        expect(document.documentElement.classList.contains('dark')).toBe(true);
        expect(document.documentElement.style.colorScheme).toBe('dark');
        expect(window.localStorage.getItem(THEME_PREF_STORAGE_KEY)).toBe('dark');
        expect(window.localStorage.getItem(THEME_RESOLVED_STORAGE_KEY)).toBe('dark');
      });

      // Explicitly switch back to Light Mode without restart
      fireEvent.click(screen.getByTestId('theme-option-light'));
      await waitFor(() => {
        expect(window.menova.appearance.set).toHaveBeenCalledWith('light');
        expect(screen.getByTestId('current-theme-label')).toHaveTextContent('Light Mode');
        expect(document.documentElement.classList.contains('dark')).toBe(false);
        expect(document.documentElement.style.colorScheme).toBe('light');
      });

      // Synchronous boot hydration respects query param / cached dark state immediately before React render
      window.localStorage.setItem(THEME_PREF_STORAGE_KEY, 'dark');
      window.localStorage.setItem(THEME_RESOLVED_STORAGE_KEY, 'dark');
      const booted = applyInitialThemeSync();
      expect(booted.resolvedTheme).toBe('dark');
      expect(document.documentElement.classList.contains('dark')).toBe(true);
    } finally {
      window.matchMedia = originalMatchMedia;
      window.localStorage.clear();
      document.documentElement.classList.remove('dark');
      delete document.documentElement.dataset.theme;
      delete document.documentElement.dataset.themePreference;
      document.documentElement.style.colorScheme = '';
    }
  });
});
