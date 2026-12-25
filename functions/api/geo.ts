interface Env {}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const cfCountry =
    (context.request as Request & { cf?: { country?: string } }).cf?.country ||
    context.request.headers.get('CF-IPCountry') ||
    'XX';

  return new Response(
    JSON.stringify({ country: cfCountry.toUpperCase() }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store'
      }
    }
  );
};