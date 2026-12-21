import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { NextRequest } from 'next/server';
import { GET as usersGet, POST as usersPost } from '../../src/app/api/users/route';
import { GET as exportGet } from '../../src/app/api/shifts/export/route';
import { POST as ordersPost } from '../../src/app/api/orders/route';
import { POST as shiftsPost } from '../../src/app/api/shifts/route';
import { db } from '../../src/db';
import { users, outlets, services, customers, orders } from '../../src/db/schema';
import { eq } from 'drizzle-orm';

describe('Next Step Improvements Verification Suite', () => {
  describe('1. PWA & Web App Manifest', () => {
    const manifestPath = path.resolve(__dirname, '../../public/manifest.json');
    const iconsDir = path.resolve(__dirname, '../../public/icons');

    it('manifest.json exists and is valid JSON with required PWA attributes', () => {
      expect(fs.existsSync(manifestPath)).toBe(true);
      const content = fs.readFileSync(manifestPath, 'utf-8');
      const json = JSON.parse(content);

      expect(json.name).toContain('LaundryOS');
      expect(json.short_name).toBe('LaundryOS');
      expect(json.start_url).toBe('/');
      expect(json.display).toBe('standalone');
      expect(json.theme_color).toBe('#047857');
      expect(Array.isArray(json.icons)).toBe(true);
      expect(json.icons.length).toBeGreaterThanOrEqual(2);
    });

    it('all icons referenced in manifest exist on disk with valid file size', () => {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      for (const icon of manifest.icons) {
        const iconPath = path.resolve(__dirname, '../../public', icon.src.replace(/^\//, ''));
        expect(fs.existsSync(iconPath)).toBe(true);
        const stat = fs.statSync(iconPath);
        expect(stat.size).toBeGreaterThan(100);
      }
    });
  });

  describe('2. Cashier Users API & Quick PIN Verification', () => {
    it('GET /api/users returns list of active staff members with role', async () => {
      const res = await usersGet();
      expect(res.status).toBe(200);
      const body = await res.json();

      expect(body.success).toBe(true);
      expect(Array.isArray(body.data)).toBe(true);
      expect(body.data.length).toBeGreaterThanOrEqual(1);

      const roles = body.data.map((u: any) => u.role);
      expect(roles.some((r: string) => ['OWNER', 'CASHIER', 'OPERATOR'].includes(r))).toBe(true);

      // Verify passwords are not leaked in list
      for (const u of body.data) {
        expect(u.passwordHash).toBeUndefined();
      }
    });

    it('POST /api/users verifies PIN correctly for existing cashier', async () => {
      // Find a user from DB
      const sampleUser = (await db.select().from(users).limit(1))[0];
      expect(sampleUser).toBeDefined();

      // Test with 1234 (standard fallback PIN)
      const req = new NextRequest('http://localhost:3000/api/users', {
        method: 'POST',
        body: JSON.stringify({
          userId: sampleUser.id,
          pin: '1234',
        }),
      });

      const res = await usersPost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.data.id).toBe(sampleUser.id);
      expect(data.data.username).toBe(sampleUser.username);
    });

    it('POST /api/users rejects incorrect PIN with 401', async () => {
      const sampleUser = (await db.select().from(users).limit(1))[0];
      const req = new NextRequest('http://localhost:3000/api/users', {
        method: 'POST',
        body: JSON.stringify({
          userId: sampleUser.id,
          pin: 'wrong_pin_999',
        }),
      });

      const res = await usersPost(req);
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toContain('salah');
    });

    it('POST /api/users rejects missing PIN with 400', async () => {
      const sampleUser = (await db.select().from(users).limit(1))[0];
      const req = new NextRequest('http://localhost:3000/api/users', {
        method: 'POST',
        body: JSON.stringify({
          userId: sampleUser.id,
        }),
      });

      const res = await usersPost(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.success).toBe(false);
    });
  });

  describe('3. CSV Export API (/api/shifts/export)', () => {
    it('GET /api/shifts/export?type=shifts returns valid CSV with UTF-8 BOM and correct headers', async () => {
      const req = new NextRequest('http://localhost:3000/api/shifts/export?type=shifts');
      const res = await exportGet(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/csv');
      expect(res.headers.get('content-disposition')).toContain('laundryos-shifts-');

      const arrayBuf = await res.arrayBuffer();
      const bytes = Buffer.from(arrayBuf);
      // Verify UTF-8 BOM: 0xEF, 0xBB, 0xBF
      expect(bytes[0]).toBe(0xef);
      expect(bytes[1]).toBe(0xbb);
      expect(bytes[2]).toBe(0xbf);

      // Verify text content
      const text = bytes.toString('utf-8');
      expect(text).toContain('ID Shift');
      expect(text).toContain('Outlet');
      expect(text).toContain('Nama Kasir');
      expect(text).toContain('Modal Awal Kasir');
      expect(text).toContain('Status Rekonsiliasi');
    });

    it('GET /api/shifts/export?type=orders returns valid orders CSV with UTF-8 BOM and headers', async () => {
      const req = new NextRequest('http://localhost:3000/api/shifts/export?type=orders');
      const res = await exportGet(req);

      expect(res.status).toBe(200);
      expect(res.headers.get('content-type')).toContain('text/csv');
      expect(res.headers.get('content-disposition')).toContain('laundryos-orders-');

      const arrayBuf = await res.arrayBuffer();
      const bytes = Buffer.from(arrayBuf);
      // Verify UTF-8 BOM: 0xEF, 0xBB, 0xBF
      expect(bytes[0]).toBe(0xef);
      expect(bytes[1]).toBe(0xbb);
      expect(bytes[2]).toBe(0xbf);

      // Verify headers
      const text = bytes.toString('utf-8');
      expect(text).toContain('No Invoice');
      expect(text).toContain('Pelanggan');
      expect(text).toContain('Total Tagihan');
      expect(text).toContain('Status Cucian');
    });
  });

  describe('4. Cashier Attribution in Orders and Shifts', () => {
    it('POST /api/orders assigns order to specific cashier when createdById is provided', async () => {
      const testCashier = (await db.select().from(users).limit(1))[0];
      const testService = (await db.select().from(services).limit(1))[0];
      const testOutlet = (await db.select().from(outlets).limit(1))[0];

      const req = new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          outletId: testOutlet.id,
          customerName: 'Test Pelanggan Cashier',
          customerPhone: '081234567890',
          createdById: testCashier.id,
          items: [
            {
              serviceId: testService.id,
              quantity: 2.5,
            },
          ],
          paymentMethod: 'CASH',
          paidAmount: 25000,
        }),
      });

      const res = await ordersPost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);

      // Check DB order
      const dbOrder = (
        await db.select().from(orders).where(eq(orders.id, data.data.id)).limit(1)
      )[0];
      expect(dbOrder).toBeDefined();
      expect(dbOrder.createdById).toBe(testCashier.id);
    });

    it('POST /api/orders handles stale/non-existent createdById gracefully with fallback', async () => {
      const testService = (await db.select().from(services).limit(1))[0];
      const testOutlet = (await db.select().from(outlets).limit(1))[0];

      const req = new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          outletId: testOutlet.id,
          customerName: 'Pelanggan Stale Cashier',
          customerPhone: '081299998888',
          createdById: 'non-existent-cashier-id-99999',
          items: [
            {
              serviceId: testService.id,
              quantity: 1,
            },
          ],
          paymentMethod: 'CASH',
          paidAmount: 10000,
        }),
      });

      const res = await ordersPost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.data.createdById).not.toBe('non-existent-cashier-id-99999');
    });

    it('POST /api/users rejects when both userId and username are missing with 400', async () => {
      const req = new NextRequest('http://localhost:3000/api/users', {
        method: 'POST',
        body: JSON.stringify({
          pin: '1234',
        }),
      });

      const res = await usersPost(req);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.error).toContain('User ID atau username');
    });

    it('POST /api/users verifies PIN successfully using username', async () => {
      const sampleUser = (await db.select().from(users).limit(1))[0];
      const req = new NextRequest('http://localhost:3000/api/users', {
        method: 'POST',
        body: JSON.stringify({
          username: sampleUser.username,
          pin: '1234',
        }),
      });

      const res = await usersPost(req);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.data.username).toBe(sampleUser.username);
    });

    it('GET /api/shifts/export sanitizes CSV formula injection and handles multi-line notes', async () => {
      // Create an order with formula injection attempt and multiline notes
      const testService = (await db.select().from(services).limit(1))[0];
      const testOutlet = (await db.select().from(outlets).limit(1))[0];

      const reqOrder = new NextRequest('http://localhost:3000/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          outletId: testOutlet.id,
          customerName: '=SUM(1,2)',
          customerPhone: '081255554444',
          notes: 'Baris satu\r\nBaris dua dengan "kutip" dan ,koma',
          items: [
            {
              serviceId: testService.id,
              quantity: 1,
            },
          ],
          paymentMethod: 'CASH',
          paidAmount: 10000,
        }),
      });
      await ordersPost(reqOrder);

      const reqExport = new NextRequest('http://localhost:3000/api/shifts/export?type=orders');
      const resExport = await exportGet(reqExport);
      expect(resExport.status).toBe(200);

      const arrayBuf = await resExport.arrayBuffer();
      const text = Buffer.from(arrayBuf).toString('utf-8');

      // Check formula injection is sanitized with leading single quote
      expect(text).toContain("'=SUM(1,2)");
      // Check multi-line and quotes are properly escaped
      expect(text).toContain('""kutip""');
    });
  });
});
