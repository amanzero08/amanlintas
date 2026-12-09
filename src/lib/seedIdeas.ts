import type { Idea } from '../types/idea';

export function buildSeedIdeas(): Idea[] {
  const now = Date.now();
  const minutesAgo = (mins: number) => new Date(now - mins * 60_000).toISOString();

  const root1Id = crypto.randomUUID();
  const child1aId = crypto.randomUUID();
  const child1bId = crypto.randomUUID();
  const grand1bId = crypto.randomUUID();

  const root2Id = crypto.randomUUID();
  const child2aId = crypto.randomUUID();
  const child2bId = crypto.randomUUID();

  const root3Id = crypto.randomUUID();
  const child3aId = crypto.randomUUID();

  return [
    {
      id: root1Id,
      parentId: null,
      content:
        'Aplikasi tukar buku tetangga per RT — warga cukup foto sampul buku yang selesai dibaca, lalu tetangga sekitar bisa meminjam 2 minggu tanpa ongkir.',
      source: 'voice',
      capturedAt: minutesAgo(140),
      createdAt: minutesAgo(140),
      lat: -6.27831,
      lng: 106.80124,
      accuracyM: 18,
      placeLabel: 'Cipete Selatan, Jakarta Selatan',
    },
    {
      id: child1aId,
      parentId: root1Id,
      content:
        'Mulai uji coba lewat formulir sederhana di grup warga dulu sebelum membangun halaman web penuh.',
      source: 'text',
      capturedAt: minutesAgo(125),
      createdAt: minutesAgo(125),
      lat: -6.27831,
      lng: 106.80124,
      accuracyM: 20,
      placeLabel: 'Cipete Selatan, Jakarta Selatan',
    },
    {
      id: child1bId,
      parentId: root1Id,
      content:
        'Perlu aturan ringan kalau buku telat kembali, misalnya sistem poin kepercayaan antarwarga bukan denda uang.',
      source: 'voice',
      capturedAt: minutesAgo(110),
      createdAt: minutesAgo(110),
      lat: -6.27825,
      lng: 106.80131,
      accuracyM: 16,
      placeLabel: 'Cipete Selatan, Jakarta Selatan',
    },
    {
      id: grand1bId,
      parentId: child1bId,
      content:
        'Setiap anggota baru dapat 3 kuota pinjam; mengembalikan tepat waktu menambah +1 poin kepercayaan.',
      source: 'text',
      capturedAt: minutesAgo(95),
      createdAt: minutesAgo(95),
      lat: -6.27825,
      lng: 106.80131,
      accuracyM: 16,
      placeLabel: 'Cipete Selatan, Jakarta Selatan',
    },
    {
      id: root2Id,
      parentId: null,
      content:
        'Audio cerita 3 menit khusus perjalanan kereta pagi: kisah asal-usul nama kawasan yang dilewati di sepanjang rute komuter.',
      source: 'text',
      capturedAt: minutesAgo(960),
      createdAt: minutesAgo(960),
      lat: -6.20084,
      lng: 106.82289,
      accuracyM: 25,
      placeLabel: 'Dukuh Atas, Jakarta Pusat',
    },
    {
      id: child2aId,
      parentId: root2Id,
      content:
        'Episode perdana bisa membahas sejarah Dukuh Atas dan Bendungan Hilir di era awal transportasi rel.',
      source: 'text',
      capturedAt: minutesAgo(940),
      createdAt: minutesAgo(940),
      lat: -6.20084,
      lng: 106.82289,
      accuracyM: 25,
      placeLabel: 'Dukuh Atas, Jakarta Pusat',
    },
    {
      id: child2bId,
      parentId: root2Id,
      content:
        'Sertakan tautan perbandingan foto arsip lama dan kondisi stasiun saat ini di halaman catatan episode.',
      source: 'voice',
      capturedAt: minutesAgo(310),
      createdAt: minutesAgo(310),
      lat: -6.90248,
      lng: 107.61871,
      accuracyM: 22,
      placeLabel: 'Citarum, Bandung',
    },
    {
      id: root3Id,
      parentId: null,
      content:
        'Ritual 2 menit sebelum tidur: catat satu hal yang membuat lega hari ini dan satu prioritas kecil untuk esok pagi agar pikiran tidak berputar.',
      source: 'text',
      capturedAt: minutesAgo(2640),
      createdAt: minutesAgo(2640),
      lat: null,
      lng: null,
      accuracyM: null,
      placeLabel: null,
    },
    {
      id: child3aId,
      parentId: root3Id,
      content:
        'Cukup satu layar tenang tanpa statistik berlebih, supaya otak langsung siap beristirahat.',
      source: 'text',
      capturedAt: minutesAgo(2620),
      createdAt: minutesAgo(2620),
      lat: null,
      lng: null,
      accuracyM: null,
      placeLabel: null,
    },
  ];
}
