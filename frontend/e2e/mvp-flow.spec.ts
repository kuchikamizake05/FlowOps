// Alur owner/operator di browser: login, CSV/webhook, antrean, claim, penugasan, resolved, audit, inbox.
// Server E2E tidak punya provider AI, jadi yang diuji di sini adalah analisis ditolak lalu koreksi manual.
// Provider yang gagal di tengah jalan diuji di backend/test/mvp-flow.test.ts.
import { expect, test, type Browser, type Page } from "@playwright/test";

const password = process.env.E2E_PASSWORD!;
const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);
/** Nilai untuk input datetime-local pada form, yang memakai WIB. */
const wibInput = (date: Date) => new Date(date.getTime() + 7 * 60 * 60_000).toISOString().slice(0, 16);

async function signIn(browser: Browser, name: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${name}@flowops.test`);
  await page.getByLabel("Kata sandi", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return page;
}

async function openException(page: Page, order: string) {
  await page.goto("/antrean");
  await page.getByRole("row", { name: new RegExp(order) }).getByRole("link", { name: "Lihat Detail" }).click();
  await expect(page.getByRole("heading", { name: `Pesanan ${order}` })).toBeVisible();
}

test("halaman terlindungi dan kata sandi salah ditolak", async ({ page }) => {
  await page.goto("/antrean");
  await expect(page).toHaveURL(/\/login/);

  await page.getByLabel("Email").fill("e2e-owner@flowops.test");
  await page.getByLabel("Kata sandi", { exact: true }).fill("kata-sandi-salah");
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page.getByText("Email atau password salah.")).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("impor sampai resolved dengan audit, inbox, dan akses silang ditolak", async ({ browser }) => {
  const owner = await signIn(browser, "e2e-owner");

  await test.step("owner mengimpor CSV", async () => {
    await owner.goto("/impor");
    await owner.getByLabel(/Isi CSV Mentah/).fill(
      [
        "source_event_id,marketplace_order_id,event_type,status,occurred_at,processing_deadline",
        `e2e-csv-1,E2E-CSV,order_updated,processing,${minutesFromNow(-5).toISOString()},${minutesFromNow(45).toISOString()}`,
      ].join("\n"),
    );
    await owner.getByRole("button", { name: "Validasi & Preview CSV" }).click();
    await owner.getByRole("button", { name: "Konfirmasi & Simpan" }).click();
    await expect(owner.getByText("Impor CSV Selesai Diproses")).toBeVisible();
  });

  await test.step("owner mengirim webhook, lalu mengirim ulang", async () => {
    await owner.getByRole("tab", { name: "Webhook Simulator" }).click();
    await owner.getByLabel(/ID Event Sumber/).fill("e2e-wh-1");
    await owner.getByLabel(/ID Pesanan Marketplace/).fill("E2E-HOOK");
    await owner.getByLabel(/Status Pesanan/).selectOption("cancellation_pending");
    await owner.getByLabel(/Waktu Event/).fill(wibInput(minutesFromNow(-5)));
    await owner.getByLabel(/Tenggat Proses/).fill("");
    await owner.getByRole("button", { name: "Kirim & Simpan Webhook" }).click();
    await expect(owner.getByText("Webhook Berhasil Disimpan")).toBeVisible();
    await owner.getByRole("button", { name: "Kirim & Simpan Webhook" }).click();
    await expect(owner.getByText("Event Terdeteksi sebagai Duplikat")).toBeVisible();
  });

  const op1 = await signIn(browser, "e2e-op1");
  const op2 = await signIn(browser, "e2e-op2");

  await test.step("operator tidak boleh membuka impor", async () => {
    await op1.goto("/impor");
    await expect(op1.getByText("Akses ditolak")).toBeVisible();
  });

  await test.step("dua operator claim exception yang sama: hanya satu berhasil", async () => {
    // Keduanya membuka halaman pada versi yang sama sebelum ada yang claim.
    await openException(op1, "E2E-CSV");
    await openException(op2, "E2E-CSV");
    await op1.getByRole("button", { name: "Ambil (Claim) Exception" }).click();
    await expect(op1.getByText(/Exception berhasil diambil/)).toBeVisible();
    await op2.getByRole("button", { name: "Ambil (Claim) Exception" }).click();
    await expect(op2.getByText("Konflik Versi Data (409)")).toBeVisible();
  });
  const claimedUrl = op1.url();

  await test.step("operator lain tidak bisa membuka exception yang sudah diambil", async () => {
    await op2.goto(claimedUrl);
    await expect(op2.getByText("Akses ditolak")).toBeVisible();
    await op2.goto("/antrean");
    await expect(op2.getByRole("row", { name: /E2E-HOOK/ })).toBeVisible();
    await expect(op2.getByRole("row", { name: /E2E-CSV/ })).toHaveCount(0);
  });

  await test.step("owner menugaskan exception kedua", async () => {
    await openException(owner, "E2E-HOOK");
    await owner.getByLabel("Penugasan Operator").selectOption("e2e-op2");
    await owner.getByRole("button", { name: "Tugaskan Operator" }).click();
    await expect(owner.getByText(/Penanggung jawab berhasil diperbarui/)).toBeVisible();
  });

  await test.step("operator menyelesaikan tugasnya", async () => {
    await op1.getByLabel(/Catatan Resolusi/).fill("Paket sudah dikemas.");
    await op1.getByRole("button", { name: "Selesaikan Exception (Resolved)" }).click();
    await expect(op1.getByText(/bersifat final/)).toBeVisible();
  });

  await test.step("owner melihat audit", async () => {
    await owner.goto(claimedUrl);
    const audit = owner.getByRole("region", { name: "Riwayat tindakan exception" });
    await expect(audit.getByText("Klaim Exception", { exact: true })).toBeVisible();
    await expect(audit.getByText("Perubahan Status", { exact: true })).toBeVisible();
    await expect(audit.getByText("Paket sudah dikemas.")).toBeVisible();
  });

  await test.step("inbox hanya berisi notifikasi milik penerima", async () => {
    await op2.goto("/notifikasi");
    const inbox = op2.getByRole("region", { name: "Inbox notifikasi pengguna" });
    await expect(inbox.getByText("Penugasan Baru")).toBeVisible();
    await expect(inbox.getByText("Exception Diambil")).toHaveCount(0);

    await op1.goto("/notifikasi");
    const other = op1.getByRole("region", { name: "Inbox notifikasi pengguna" });
    await expect(other.getByText("Exception Diambil").first()).toBeVisible();
    await expect(other.getByText("Penugasan Baru")).toHaveCount(0);
  });
});

test("analisis AI tidak tersedia, operator mengisi triage manual lalu menyelesaikan komplain", async ({ browser }) => {
  const owner = await signIn(browser, "e2e-owner");
  await owner.goto("/impor");
  await owner.getByLabel(/Isi CSV Mentah/).fill(
    [
      "source_event_id,marketplace_order_id,event_type,status,occurred_at,complaint_text",
      `e2e-csv-ai,E2E-KOMPLAIN,complaint_received,shipped,${minutesFromNow(-5).toISOString()},Barang pecah saat diterima.`,
    ].join("\n"),
  );
  await owner.getByRole("button", { name: "Validasi & Preview CSV" }).click();
  await owner.getByRole("button", { name: "Konfirmasi & Simpan" }).click();
  await expect(owner.getByText("Impor CSV Selesai Diproses")).toBeVisible();

  const op1 = await signIn(browser, "e2e-op1");
  await openException(op1, "E2E-KOMPLAIN");
  await op1.getByRole("button", { name: "Ambil (Claim) Exception" }).click();
  await expect(op1.getByText(/Exception berhasil diambil/)).toBeVisible();

  const triage = op1.getByRole("region", { name: "Saran AI triage dan koreksi operator" });
  await triage.getByRole("button", { name: "Analisis dengan AI" }).click();
  await expect(triage.getByRole("alert")).toBeVisible();

  await triage.getByRole("button", { name: "Isi Manual" }).click();
  await triage.locator("#triage-summary").fill("Barang pecah saat diterima.");
  await triage.locator("#triage-action").fill("Minta foto bukti.");
  await triage.locator("#triage-note").fill("Diisi manual karena AI tidak tersedia.");
  await triage.getByRole("button", { name: "Simpan Koreksi Manual" }).click();
  await expect(triage.getByText("Koreksi triage berhasil disimpan")).toBeVisible();

  await op1.getByLabel(/Catatan Resolusi/).fill("Pembeli sudah dibalas.");
  await op1.getByRole("button", { name: "Selesaikan Exception (Resolved)" }).click();
  await expect(op1.getByText(/bersifat final/)).toBeVisible();
  const audit = op1.getByRole("region", { name: "Riwayat tindakan exception" });
  await expect(audit.getByText("Koreksi Triage Operator", { exact: true })).toBeVisible();
});
