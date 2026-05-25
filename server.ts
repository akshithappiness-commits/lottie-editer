import express from "express";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

// Initialize Express
const app = express();
const PORT = 3000;

app.use(express.json({ limit: "50mb" }));

// Initialize Gemini API
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Help endpoints
app.get("/api/health", (req, res) => {
  res.json({ status: "healthy", time: new Date().toISOString() });
});

// AI Lottie Generator endpoint
app.post("/api/generate-lottie", async (req, res) => {
  try {
    const { prompt, compositionType, colors, speedMode } = req.body;

    if (!prompt) {
      return res.status(400).json({ error: "Missing prompt parameter" });
    }

    const colorInstruction = colors ? `Use this primary color scheme (normalized RGB 0-1 values): ${JSON.stringify(colors)}.` : "Select a professional and eye-friendly, high-contrast color scheme.";
    const fps = 30;
    const durationFrames = speedMode === "fast" ? 45 : speedMode === "slow" ? 90 : 60; // default 2 seconds

    const systemInstruction = `You are an expert Adobe After Effects developer and Lottie (Bodymovin) animation JSON generator.
Generate a valid, fully-functional, high-quality, and smooth Lottie animation JSON structure.
You MUST output ONLY valid JSON matching the official Lottie format. Do NOT embed Markdown, formatting blocks like \\\`\\\`\\\`json, or text. Just pure JSON.

Lottie format quick rules:
- v: "5.7.5"
- fr: ${fps}
- ip: 0, op: ${durationFrames}
- w: 500, h: 500
- nm: "AI Generated Animation"
- assets: []
- layers: Array of layer objects.
  Each layer MUST contain:
    - ty: number (1 = Solid, 4 = Shape, 5 = Text)
    - ind: running index starting from 1
    - nm: string name of the layer
    - sr: 1
    - ks: transform properties object { o: {a:0, k:100}, r: {a:0, k:0}, p: {a:0, k:[250,250,0]}, a: {a:0, k:[0,0,0]}, s: {a:0, k:[100,100,100]} }
    - ip: 0, op: ${durationFrames}, st: 0, bm: 0
    - shapes: For Shape Layers (ty: 4), array of shape items.
      Each shape group (ty: 'gr') contains an 'it' array with shape elements:
        - Rect (ty: 'rc'): { ty: 'rc', d: 1, s: {a:0, k:[100,100]}, p: {a:0, k:[0,0]}, r: {a:0, k:0}, nm: 'Rect' }
        - Ellipse (ty: 'el'): { ty: 'el', d: 1, s: {a:0, k:[100,100]}, p: {a:0, k:[0,0]}, nm: 'Ellipse' }
        - Star / Poly (ty: 'sr'): { ty: 'sr', sy: 1, p: {a:0, k:[0,0]}, r: {a:0, k:0}, pt: {a:0, k:5}, ir: {a:0, k:20}, is: {a:0, k:0}, or: {a:0, k:50}, os: {a:0, k:0}, nm: 'Star' }
        - Fill (ty: 'fl'): { ty: 'fl', c: {a:0, k:[0.1, 0.5, 0.9, 1]}, o: {a:0, k:100}, r: 1, nm: 'Fill' }. Note: 'c' (color) values are RGB arrays containing 4 numbers between 0 and 1! (e.g. Red is [1, 0, 0, 1])
        - Stroke (ty: 'st'): { ty: 'st', c: {a:0, k:[1, 1, 1, 1]}, o: {a:0, k:100}, w: {a:0, k:4}, lc: 1, lj: 1, ml: 4, nm: 'Stroke' }
        - Transform (ty: 'tr'): { ty: 'tr', p: {a:0, k:[0,0]}, a: {a:0, k:[0,0]}, s: {a:0, k:[100,100]}, r: {a:0, k:0}, o: {a:0, k:100}, nm: 'Group Transform' }

Create a beautiful motion graphic for this request: "${prompt}".
${colorInstruction}
Ensure the animation starts and loops flawlessly over ${durationFrames} frames.
Use subtle Keyframe animations for continuous rotation, scaling, or position transitions if suitable! For animations, set 'a: 1' (animated) and provide 'k' as an array of keyframe objects. E.g., for continuous rotation or bouncing. Keep it simple and robust so it renders beautifully in standard Bodymovin / lottie-web.`;

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: `Generate a beautiful Lottie JSON for the following animation request: "${prompt}". Composition type: "${compositionType || "Abstract Icon"}". Duration: ${durationFrames} frames. Provide ONLY the valid, parseable JSON code, no markdown wrappers, no descriptions, no conversational text.`,
      config: {
        systemInstruction: systemInstruction,
        responseMimeType: "application/json",
      },
    });

    const lottieText = response.text || "";
    // Clean potential markdown leftovers
    let cleanedJson = lottieText.trim();
    if (cleanedJson.startsWith("```json")) {
      cleanedJson = cleanedJson.substring(7);
    }
    if (cleanedJson.endsWith("```")) {
      cleanedJson = cleanedJson.substring(0, cleanedJson.length - 3);
    }
    cleanedJson = cleanedJson.trim();

    // Verify it is parseable JSON
    try {
      const parsedLottie = JSON.parse(cleanedJson);
      return res.json({ success: true, lottie: parsedLottie });
    } catch (parseError: any) {
      console.error("Gemini output was not valid JSON:", cleanedJson);
      return res.status(500).json({
        error: "Generated animation schema was invalid. Please try restructuring your description.",
        details: parseError.message,
        rawOutput: lottieText.slice(0, 1000)
      });
    }

  } catch (error: any) {
    console.error("Failed to generate Lottie animation:", error);
    res.status(500).json({ error: error.message || "An error occurred during generation." });
  }
});

// Setup Vite Dev Server / Static files
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Lottie Studio] Server live on http://localhost:${PORT}`);
  });
}

startServer();
