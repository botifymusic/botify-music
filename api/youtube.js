export default async function handler(req, res) {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) {
      return res.status(400).json({ error: 'Search query missing' });
    }

    const key = process.env.YOUTUBE_API_KEY;
    if (!key) {
      return res.status(500).json({ error: 'API key missing' });
    }

    const searchQuery = `${q} official song`;

    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.search = new URLSearchParams({
      part: 'snippet',
      type: 'video',
      videoCategoryId: '10',
      maxResults: '20',
      order: 'relevance',
      q: searchQuery,
      key
    }).toString();

    const response = await fetch(url);
    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || 'YouTube API error'
      });
    }

    const items = (data.items || []).map(item => ({
      videoId: item.id.videoId,
      title: item.snippet.title,
      channel: item.snippet.channelTitle,
      thumbnail: item.snippet.thumbnails.medium?.url
    }));

    return res.status(200).json({ items });
  } catch (error) {
    return res.status(500).json({ error: 'Server error' });
  }
}

