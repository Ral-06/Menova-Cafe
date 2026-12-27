import { BrowserWindow } from 'electron';
import type { PrintJobResult, SystemPrinterInfo } from '@/types/models';
import { DomainValidationError } from '@/services/cafeService';
import type { AppLogger } from '@/services/logger';

export async function listSystemPrinters(
  win: BrowserWindow | null
): Promise<SystemPrinterInfo[]> {
  if (!win || win.isDestroyed()) {
    return [];
  }
  const printers = await win.webContents.getPrintersAsync();
  return printers.map((p) => {
    const raw = p as unknown as { status?: number; isDefault?: boolean };
    return {
      name: p.name,
      displayName: p.displayName || p.name,
      description: p.description ?? '',
      status: typeof raw.status === 'number' ? raw.status : 0,
      isDefault: Boolean(raw.isDefault)
    };
  });
}

export async function executeThermalPrint(params: {
  html: string;
  paperWidthMm: 58 | 80;
  printerName: string;
  silent: boolean;
  parentWindow: BrowserWindow | null;
  logger: AppLogger;
}): Promise<PrintJobResult> {
  const { html, paperWidthMm, printerName, silent, parentWindow, logger } = params;

  const availablePrinters = await listSystemPrinters(parentWindow);
  if (printerName) {
    const matched = availablePrinters.find((p) => p.name === printerName);
    if (!matched) {
      throw new DomainValidationError(
        `Configured printer "${printerName}" is not installed or unavailable on this system.`
      );
    }
  }

  if (silent && availablePrinters.length === 0) {
    throw new DomainValidationError(
      'Silent thermal printing is enabled, but no OS printers were detected on this computer.'
    );
  }

  const printWin = new BrowserWindow({
    show: false,
    width: paperWidthMm === 58 ? 300 : 420,
    height: 700,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  try {
    await printWin.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);

    const result = await new Promise<{ success: boolean; failureReason?: string }>((resolve) => {
      printWin.webContents.print(
        {
          silent,
          deviceName: printerName || undefined,
          printBackground: false,
          margins: { marginType: 'none' }
        },
        (success, failureReason) => {
          resolve({ success, failureReason });
        }
      );
    });

    if (!result.success) {
      const reason = result.failureReason || 'Print job was cancelled or rejected by printer spooler.';
      logger.warn('Printer', `Thermal print failed (${paperWidthMm}mm): ${reason}`, {
        printerName: printerName || 'dialog',
        silent
      });
      throw new DomainValidationError(`Printing did not complete: ${reason}`);
    }

    const targetLabel = printerName || 'OS Print Spooler';
    logger.info('Printer', `Printed ${paperWidthMm}mm slip cleanly`, {
      printerName: targetLabel,
      silent
    });

    return {
      printed: true,
      printerName: targetLabel,
      paperWidthMm,
      silent,
      message: `Sent ${paperWidthMm}mm layout to ${targetLabel}.`
    };
  } finally {
    if (!printWin.isDestroyed()) {
      printWin.close();
    }
  }
}
