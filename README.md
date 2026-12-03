# Jeff

Jeff ist ein Küchen-Gedächtnis für Menschen, die gut essen wollen, ohne viel Zeit zu verlieren. Die App kennt deinen Vorrat, deine Einkaufsliste, deine Küche und was dir bekommt. Geplant wird im Chat, den du sowieso nutzt (Claude oder ChatGPT): „Ich bin auf dem Weg zum Edeka“ oder „Ich hab 20 Minuten und Hunger“. Der Chat liest und schreibt Jeff direkt über einen eigenen Connector, mit deinem normalen Abo und ohne API-Kosten.

- **Kochen:** Rezept mit Mise en Place, Zeitleiste, Timern für alles, was nebenher läuft, und kurzen „Warum?“-Erklärungen. Beim Abschluss prüfst du, was wirklich verbraucht wurde, und legst Reste an.
- **Einkauf:** eine fortlaufende Liste in Laufreihenfolge. Abhaken im Laden, Abschluss bucht nur Gekauftes in den Vorrat, der Rest bleibt für das nächste Mal. Danach Lagertipps.
- **Vorrat:** Gezähltes (Eier, Bananen, Reste) mit Menge, Basics (Salz, Öl, Reis) nur als Da / Wenig / Leer.
- **Verlauf:** was du gegessen hast und wie es dir danach ging (inkl. Laktose-Markierung), plus alle gekochten Rezepte und Favoriten.

## Wie es gebaut ist

| Teil            | Technik                                                    | Läuft auf    |
| --------------- | ---------------------------------------------------------- | ------------ |
| App             | SvelteKit (statisch), installierbar als Web-App            | GitHub Pages |
| Daten und Login | Postgres mit Row Level Security, Supabase Auth             | Supabase     |
| Chat-Connector  | MCP-Server als Edge Function, OAuth 2.1 über Supabase Auth | Supabase     |

Nur zwei Konten: GitHub und Supabase (beide kostenlos nutzbar).

**Sicherheit in einem Satz:** Browser und Chat handeln immer mit dem Token des angemeldeten Nutzers, jede Tabelle ist per RLS auf ihren Besitzer beschränkt, und es gibt nirgends einen Service-Role-Key.

- Mengenbuchungen (Einkauf abschließen, Kochen abschließen) passieren in Datenbankfunktionen in einer Transaktion und sind gegen doppeltes Antippen geschützt.
- Alles, was der Chat schreibt, wird vorher gegen ein festes Schema geprüft (`supabase/functions/_shared/schema.ts`).
- Strenge Content Security Policy: Die App darf nur mit sich selbst und deinem Supabase-Projekt sprechen.
- Der Chat bekommt erst Zugriff, wenn du ihn auf der Freigabeseite von Jeff erlaubst. Im Profil siehst du alle verbundenen Apps und kannst sie widerrufen.

## Installation (ca. 15 Minuten)

### 1. Supabase-Projekt

1. Auf [supabase.com](https://supabase.com/dashboard) ein neues Projekt anlegen. Datenbank-Passwort notieren.
2. **Project Settings → API Keys:** die Project URL und den **Publishable Key** notieren (nicht den Secret Key).
3. **Account → Access Tokens:** ein Token für GitHub anlegen.

### 2. GitHub-Repository

1. Dieses Repository forken oder als eigenes (privates oder öffentliches) Repository anlegen.
2. **Settings → Pages:** Source auf **GitHub Actions** stellen.
3. **Settings → Secrets and variables → Actions:**
   - Secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`
   - Variables: `SUPABASE_PROJECT_REF` (der Teil vor `.supabase.co`), `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_KEY`
4. **Actions → Deploy → Run workflow.** Das richtet die Datenbank ein, veröffentlicht den Chat-Connector und die App. Die Adresse der App steht danach unter Settings → Pages, z. B. `https://NAME.github.io/jeff/`.

### 3. Anmeldung und Chat-Freigabe in Supabase

1. **Authentication → URL Configuration:** Site URL = deine App-Adresse ohne abschließendes `/` (z. B. `https://NAME.github.io/jeff`). Als Redirect URL `https://NAME.github.io/jeff/**` eintragen.
2. **Authentication → OAuth Server:** einschalten, Authorization Path `/oauth/consent`, **Dynamic Client Registration** erlauben (damit sich Claude bzw. ChatGPT selbst anmelden können; Zugriff gibt es trotzdem nur nach deiner Freigabe).
3. **Authentication → Users → Add user:** dein Konto mit E-Mail und Passwort anlegen.
4. **Authentication → Sign In / Providers:** „Allow new users to sign up“ ausschalten. Dann kann sich niemand sonst ein Konto in deinem Projekt anlegen.

### 4. Chat verbinden

In der App unter **Profil → Chat verbinden** steht die Connector-Adresse (`https://PROJEKT.supabase.co/functions/v1/mcp`) und eine Schritt-für-Schritt-Anleitung für Claude und ChatGPT. Die Coach-Anleitung bringt der Connector selbst mit; für ein Chat-Projekt kannst du sie dort zusätzlich kopieren.

Tipp: In Claude ein Projekt „Jeff“ anlegen, den Connector darin aktivieren und unterwegs per Sprache nutzen.

## Entwickeln

Voraussetzung: Node 22.

```sh
npm install
cp .env.example .env   # Werte deines Supabase-Projekts eintragen
npm run dev
```

Prüfungen (laufen auch automatisch in GitHub Actions):

```sh
npm run lint && npm run check   # Format, Lint, Typen
npm test                        # App-Logik
npm run test:mcp                # Chat-Connector über echtes MCP-JSON-RPC
npm run test:db                 # Schema, RLS und Buchungen gegen ein lokales Postgres (braucht postgres/initdb)
```

Für ein komplettes lokales Supabase (Docker) gibt es `npx supabase start`; die Konfiguration liegt in `supabase/config.jsonc`.

### Aufbau

```
src/routes/            Seiten: Kochen, Einkauf, Vorrat, Verlauf, Profil, Login, OAuth-Freigabe
src/lib/               Datenzugriff mit Live-Updates, Timer, Komponenten
supabase/migrations/   Datenbank: Tabellen, RLS, Buchungsfunktionen
supabase/functions/    mcp/ = Chat-Connector, _shared/ = Schema und Coach-Anleitung (auch von der App genutzt)
tests/                 Datenbank-Tests
```

## Lizenz

MIT
