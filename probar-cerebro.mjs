// Prueba del "cerebro" del recomendador: llama a la API de Claude y pide
// pelis/series disponibles en las plataformas dadas, para ver en pareja.
// La API key se lee del archivo, nunca se imprime.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const KEY = readFileSync(join(homedir(), ".llaves", "anthropic-coach.txt"), "utf8").trim();

// --- Configurable ---
const PLATAFORMAS = ["Disney+"];           // lo que Miguel tiene hoy
const PAIS = "Perú";
const MOOD = process.argv.slice(2).join(" ") || "algo relajado para ver en pareja una noche de semana, que no sea muy largo";
// --------------------

const system = `Eres un recomendador de cine y series para una pareja. Reglas:
- SOLO recomienda títulos que estén disponibles en estas plataformas y país: ${PLATAFORMAS.join(", ")} (${PAIS}).
- NO inventes títulos ni los pongas si no estás razonablemente seguro de que están en el catálogo de esa plataforma en ${PAIS}. Si dudas, marca confianza_disponible "media" o "baja".
- Prioriza cosas buenas para ver en pareja, variadas (no 5 de lo mismo).
- Da 5 recomendaciones.
Responde ÚNICAMENTE con un objeto JSON válido (sin texto antes ni después, sin \`\`\`) con esta forma:
{"recomendaciones":[{"titulo":"","tipo":"pelicula|serie","anio":0,"genero":"","plataforma":"","duracion":"","porque":"","confianza_disponible":"alta|media|baja"}]}`;

const res = await fetch("https://api.anthropic.com/v1/messages", {
  method: "POST",
  headers: {
    "x-api-key": KEY,
    "anthropic-version": "2023-06-01",
    "content-type": "application/json"
  },
  body: JSON.stringify({
    model: "claude-sonnet-5-5",
    max_tokens: 1500,
    system,
    messages: [{ role: "user", content: `Mood/pedido: ${MOOD}` }]
  })
});

if (!res.ok) {
  console.error("Error HTTP", res.status, await res.text());
  process.exit(1);
}
const data = await res.json();
const texto = data.content.filter(b => b.type === "text").map(b => b.text).join("");
const m = texto.match(/\{[\s\S]*\}/);
if (!m) { console.error("No vino JSON:", texto); process.exit(1); }
const parsed = JSON.parse(m[0]);

console.log(`\nMood: ${MOOD}`);
console.log(`Plataformas: ${PLATAFORMAS.join(", ")} (${PAIS})\n`);
parsed.recomendaciones.forEach((r, i) => {
  console.log(`${i + 1}. ${r.titulo} (${r.anio}) — ${r.tipo}, ${r.genero} · ${r.duracion}`);
  console.log(`   📺 ${r.plataforma}  |  disponibilidad: ${r.confianza_disponible}`);
  console.log(`   ${r.porque}\n`);
});
console.log(`Tokens: in ${data.usage.input_tokens} / out ${data.usage.output_tokens}`);
