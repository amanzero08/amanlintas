/**
 * Cek integrasi Gemini: pastikan model yang dikonfigurasi benar-benar tersedia
 * dan bisa dipanggil. Jalankan manual dengan:
 *
 *   npm run check:gemini
 *
 * Membaca GEMINI_API_KEY dari .env.local / .env. Tidak mencetak API key.
 */
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';

dotenv.config({ path: '.env.local', quiet: true });
dotenv.config({ quiet: true });

const apiKey = process.env.GEMINI_API_KEY?.trim();
const primaryModel = process.env.GEMINI_MODEL_PRIMARY?.trim() || 'gemini-4-hydrogen';
const fallbackModel = process.env.GEMINI_MODEL_FALLBACK?.trim() || 'gemini-3.1-flash-lite';

async function main(): Promise<void> {
  if (!apiKey) {
    console.error('GEMINI_API_KEY tidak ditemukan di .env.local / .env.');
    process.exit(1);
  }

  const listRes = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}&pageSize=1000`
  );
  if (!listRes.ok) {
    console.error(`Gagal mengambil daftar model Gemini (HTTP ${listRes.status}).`);
    process.exit(1);
  }

  const list = (await listRes.json()) as {
    models?: { name: string; supportedGenerationMethods?: string[] }[];
  };
  const available = new Set(
    (list.models ?? [])
      .filter((model) => model.supportedGenerationMethods?.includes('generateContent'))
      .map((model) => model.name.replace(/^models\//, ''))
  );

  const missing = [primaryModel, fallbackModel].filter((model) => !available.has(model));
  if (missing.length > 0) {
    console.error(`Model tidak tersedia untuk generateContent: ${missing.join(', ')}`);
    console.error(
      `Contoh model yang tersedia: ${Array.from(available).slice(0, 15).join(', ')}`
    );
    process.exit(1);
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  for (const model of [primaryModel, fallbackModel]) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: 'Balas hanya dengan JSON {"ok":true}.',
        config: { responseMimeType: 'application/json' },
      });
      const text = (response.text ?? '').trim().replace(/\s+/g, ' ');
      console.log(`${model}: OK (${text.slice(0, 80)})`);
    } catch (err) {
      console.error(`${model}: GAGAL — ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
  }

  console.log('Semua model AI siap dipakai.');
}

await main();
