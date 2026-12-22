const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none"><rect width="128" height="128" rx="28" fill="#061b1a"/><path d="M64 7C69 37 91 59 121 64C91 69 69 91 64 121C59 91 37 69 7 64C37 59 59 37 64 7Z" fill="#16c9ae" stroke="#b8fff0" stroke-width="5" stroke-linejoin="round"/></svg>`;

export function GET() {
  return new Response(favicon, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=86400",
    },
  });
}
