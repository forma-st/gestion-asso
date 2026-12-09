import { NextResponse, type NextRequest } from "next/server";

/** Transmet la page demandée aux pages serveur : après connexion, on y revient (lien de pointage, d'une fiche…). */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  headers.set("x-page", request.nextUrl.pathname + request.nextUrl.search);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/gestion/:path*", "/pointage/:path*", "/espace/:path*"] };
