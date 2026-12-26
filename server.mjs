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
- Devuelve 4 recomendaciones variadas entre sí.
- "porque": UNA frase (máx 16 palabras) que conecte con lo que pidió.
- "resumen": frase corta tipo título para la pantalla de resultados (máx 8 palabras).
Responde SOLO con JSON válido, sin texto ni \`\`\`:
{"resumen":"","items":[{"titulo":"","tipo":"pelicula|serie","anio":0,"genero":"","duracion":"","porque":"","confianza":"alta|media|baja"}]}`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-5-5", max_tokens: 2500, system,
      messages: [{ role: "user", content: `Respuestas del test:\n${pares}` }]
    })
  });
  if (!res.ok) throw new Error(`Claude ${res.status}: ${await res.text()}`);
  const data = await res.json();
  const texto = data.content.filter(b => b.type === "text").map(b => b.text).join("");
  return JSON.parse(texto.match(/\{[\s\S]*\}/)[0]);
}

const server = createServer(async (req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    return res.end(PAGE);
  }
  if (req.method === "POST" && req.url === "/api/recomendar") {
    let body = "";
    req.on("data", c => body += c);
    req.on("end", async () => {
      try {
        const { respuestas = [], preguntas = [] } = JSON.parse(body || "{}");
        const out = await recomendar(respuestas, preguntas);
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
