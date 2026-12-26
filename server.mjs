// Servidor local del recomendador: sirve la cara y llama a Claude con el test.
// La API key se lee del archivo y vive solo aquí, nunca llega al navegador.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = dirname(fileURLToPath(import.meta.url));
// La key: en el VPS viene de la variable de entorno; en local, del archivo de llaves.
function leerKey() {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY.trim();
  return readFileSync(join(homedir(), ".llaves", "anthropic-coach.txt"), "utf8").trim();
}
const KEY = leerKey();
const PUERTO = process.env.PORT || 5577;

// Config del usuario (luego vendrá de su perfil)
const PLATAFORMAS = ["Disney+"];
const PAIS = "Perú";

const PAGE = readFileSync(join(DIR, "web", "app.html"), "utf8");

async function recomendar(respuestas, preguntas) {
  const pares = (preguntas || []).map((q, i) => `- ${q} ${respuestas[i] || ""}`).join("\n");
  const system = `Eres un recomendador de cine y series para una persona y su pareja en ${PAIS}.
Plataformas disponibles: ${PLATAFORMAS.join(", ")}.
Reglas:
- SOLO recomienda títulos que creas disponibles HOY en esas plataformas en ${PAIS}. Si dudas, marca confianza "media" o "baja". No inventes.
- Usa las respuestas del test para acertar el tono, el tiempo y el tipo.
- Devuelve 8 recomendaciones variadas entre sí, de la mejor a la peor. Después se comprueba cuáles están en el catálogo.
- "porque": UNA frase (máx 16 palabras) que conecte con lo que pidió.
- "resumen": frase corta tipo título para la pantalla de resultados (máx 8 palabras).
Responde SOLO con JSON válido, sin texto ni \`\`\`:
{"resumen":"","items":[{"titulo":"","tipo":"pelicula|serie","anio":0,"genero":"","duracion":"","porque":"","confianza":"alta|media|baja"}]}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-5-5", max_tokens: 4000, system,
      messages: [{ role: "user", content: `Respuestas del test:\n${pares}` }]
    })
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const texto = data.content.filter(b => b.type === "text").map(b => b.text).join("");
  return JSON.parse(texto.match(/\{[\s\S]*\}/)[0]);
}

// Tope diario de llamadas a Claude: la URL es publica y la key la paga Miguel.
const TOPE_DIARIO = Number(process.env.TOPE_DIARIO || 150);
let dia = "", usadas = 0;
function gastar() {
  const hoy = new Date().toISOString().slice(0, 10);
  if (hoy !== dia) { dia = hoy; usadas = 0; }
  if (usadas >= TOPE_DIARIO) throw new Error("Se alcanzó el tope de hoy, prueba mañana");
  usadas++;
}

// Busca la ficha oficial del titulo en disneyplus.com. Solo devuelve enlaces
// que vinieron en los resultados de la busqueda, nunca uno inventado.
const enlaces = new Map();
async function buscarEnlace(titulo, anio, tipo) {
  const clave = `${titulo}|${anio}|${tipo}`.toLowerCase();
  if (enlaces.has(clave)) return enlaces.get(clave);
  gastar();
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    signal: AbortSignal.timeout(45000),
    body: JSON.stringify({
      model: "claude-sonnet-5-5", max_tokens: 2000,
      tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 2, allowed_domains: ["disneyplus.com"] }],
      messages: [{ role: "user", content: `Busca en disneyplus.com la ficha principal (URL con /browse/entity-) de esta ${tipo === "serie" ? "serie" : "película"}: "${titulo}" (${anio}). No sirven trailers, recaps, extras ni otra versión. Responde solo con la URL, o NO si no aparece.` }]
    })
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const re = /entity-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
  const vistos = new Set(data.content
    .filter(b => b.type === "web_search_tool_result" && Array.isArray(b.content))
    .flatMap(b => b.content).map(r => (r.url || "").match(re)?.[0]).filter(Boolean));
  const elegido = data.content.filter(b => b.type === "text").map(b => b.text).join("").match(re)?.[0];
  const url = elegido && vistos.has(elegido) ? `https://www.disneyplus.com/browse/${elegido}` : null;
  if (url) enlaces.set(clave, url);
  return url;
}

// La ficha en la web de Peru trae titulo solo si esta disponible aqui.
async function tituloEnPeru(url) {
  const r = await fetch(url.replace("disneyplus.com/", "disneyplus.com/es-pe/"), {
    headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) throw new Error(`Disney+ ${r.status}`);
  return (await r.text()).match(/<meta property="og:title" content="(?:Ver )?([^"]+?) \| Disney\+"/)?.[1] || null;
}

// Deja solo los titulos comprobados en Peru, de a 4 para no buscar de mas.
async function comprobar(items) {
  const buenos = [];
  for (let i = 0; i < items.length && buenos.length < 4; i += 4) {
    const tanda = await Promise.all(items.slice(i, i + 4).map(async it => {
      try {
        const url = await buscarEnlace(it.titulo, it.anio, it.tipo);
        if (!url || !(await tituloEnPeru(url))) return null;
        return { ...it, url, confianza: "alta" };
      } catch (e) { console.error("Comprobando", it.titulo, e.message); return null; }
    }));
    buenos.push(...tanda.filter(Boolean));
  }
  return buenos.slice(0, 4);
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(PAGE);
  }
  if (req.method === "POST" && (req.url === "/api/recomendar" || req.url === "/api/enlace")) {
    let body = "";
    req.on("data", c => { body += c; if (body.length > 5000) req.destroy(); });
    req.on("end", async () => {
      try {
        const pedido = JSON.parse(body || "{}");
        let out;
        if (req.url === "/api/enlace") {
          out = { url: await buscarEnlace(String(pedido.titulo || "").slice(0, 120), Number(pedido.anio) || "", pedido.tipo) };
        } else {
          gastar();
          out = await recomendar(pedido.respuestas || [], pedido.preguntas || []);
          out.items = await comprobar(out.items || []);
          if (!out.items.length) throw new Error("No pude comprobar títulos en Disney+, prueba de nuevo");
        }
        res.writeHead(200, { "content-type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(out));
      } catch (e) {
        console.error("Error:", e.message);
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: e.message }));
      }
    });
    return;
  }
  res.writeHead(404); res.end("no encontrado");
});

server.listen(PUERTO, () => console.log(`Recomendador en http://localhost:${PUERTO}`));
