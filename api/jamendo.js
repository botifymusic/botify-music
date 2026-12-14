
// Server-side proxy: keeps the Jamendo key out of the browser
const PATHS = ['tracks', 'artists', 'albums'];

const PARAMS = [
  'order',
  'search',
  'namesearch',
  'artist_name',
  'artist_id',
  'album_id',
  'fuzzytags',
  'lang',
  'limit'
];

export default async function handler(req, res) {
  const { path } = req.query;

  if (!PATHS.includes(path)) {
    return res.status(400).json({ error: 'Unknown path' });
  }

  if (!process.env.JAMENDO_CLIENT_ID) {
    return res.status(500).json({
      error: 'JAMENDO_CLIENT_ID is not set'
    });
  }

  const q = new URLSearchParams({
    client_id: process.env.JAMENDO_CLIENT_ID,
    format: 'json'
  });

  for (const k of PARAMS) {
    if (req.query[k]) {
      q.set(k, String(req.query[k]).slice(0, 80));
    }
  }

  try {
    const response = await fetch(
      `https://api.jamendo.com/v3.0/${path}/?${q}`
    );

    const data = await response.json();

    if (data.headers?.status !== 'success') {
      throw new Error(data.headers?.error_message);
    }

    res.setHeader('Cache-Control', 's-maxage=300');
    return res.status(200).json(data.results);

  } catch (e) {
    return res.status(502).json({
      error: e.message || 'Music service unavailable'
    });
  }
}

