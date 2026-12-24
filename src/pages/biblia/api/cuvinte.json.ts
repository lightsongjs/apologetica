import type { APIRoute } from 'astro';
import { dateCitire } from '../../../lib/date-citire';

/** Pentru pagina de capitol: cerute abia când e ceva de socotit, ca să nu stea în 1346 de pagini. */
export const GET: APIRoute = () =>
  new Response(JSON.stringify(dateCitire()), { headers: { 'Content-Type': 'application/json' } });
