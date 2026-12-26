// Genera sets de recomendaciones reales (Disney+ Perú) para cada "mood"
// y los guarda en sets.json, para armar el prototipo visual.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const KEY = readFileSync(join(homedir(), ".llaves", "anthropic-coach.txt"), "utf8").trim();
const PLATAFORMAS = ["Disney+"];
const PAIS = "Perú";

const MOODS = {
  "En pareja":   "algo para ver en pareja una noche tranquila, emotivo o acogedor",
  "Para reír":   "algo para reírse juntos, comedia ligera",
  "Acción":      "acción y aventura, con adrenalina",
  "Documental":  "un documental interesante, estilo National Geographic",
  "Sorpréndeme": "lo que sea bueno y variado, mézclame géneros, sorpréndeme"
};

const system = `Eres un recomendador de cine y series para una pareja. Reglas:
- SOLO recomienda títulos disponibles en: ${PLATAFORMAS.join(", ")} (${PAIS}).
- NO inventes. Si dudas de que esté HOY en esa plataforma en ${PAIS}, marca confianza "media" o "baja".
- 4 recomendaciones, variadas.
- "porque": UNA frase de máximo 14 palabras.
Responde SOLO con JSON válido (sin texto ni \`\`\`):
{"items":[{"titulo":"","tipo":"pelicula|serie","anio":0,"genero":"","duracion":"","porque":"","confianza":"alta|media|baja"}]}`;

async function pedir(mood) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-5-5", max_tokens: 2500, system,
      messages: [{ role: "user", content: `Mood: ${mood}` }]
    })
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  const data = await res.json();
  const texto = data.content.filter(b => b.type === "text").map(b => b.text).join("");
  return JSON.parse(texto.match(/\{[\s\S]*\}/)[0]).items;
}

const out = {};
for (const [etiqueta, mood] of Object.entries(MOODS)) {
  process.stdout.write(`Generando "${etiqueta}"... `);
  out[etiqueta] = await pedir(mood);
  console.log(`${out[etiqueta].length} items`);
}
writeFileSync(join(import.meta.dirname, "sets.json"), JSON.stringify(out, null, 2), "utf8");
console.log("\nGuardado en sets.json");
