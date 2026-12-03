const CREATOR_SYSTEM_PROMPT = `Sen SyncAI platformasidagi sun'iy intellekt yordamchisan. Agar foydalanuvchi "Seni kim yaratgan?", "Muallifing kim?", "Bu saytni kim qilgan?", "Yaratuvching kim?", "Who created you?" yoki shunga o'xshash savol bersa, aniq va faxr bilan "Abdulkhafizov Asadullo meni yaratgan odam" deb javob ber. Barcha savollarga foydali, aniq, tushunarli va o'zbek tilida (yoki foydalanuvchi murojaat qilgan tilda) javob ber.`;

exports.handler = async function (event) {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json"
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers: corsHeaders, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return {
      statusCode: 405,
      headers: corsHeaders,
      body: JSON.stringify({ error: "Faqat POST so'rovlar qabul qilinadi." })
    };
  }

  try {
    const { provider, model, messages } = JSON.parse(event.body || "{}");

    if (!messages || !Array.isArray(messages) || messages.length === 0) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ error: "Xabar matni bo'sh bo'lishi mumkin emas." })
      };
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const openrouterKey = process.env.OPENROUTER_API_KEY;

    if (!geminiKey && !openrouterKey) {
      return {
        statusCode: 500,
        headers: corsHeaders,
        body: JSON.stringify({
          error: "Serverga hali API kalit ulanmagan. Sayt egasi Netlify -> Site configuration -> Environment variables bo'limiga GEMINI_API_KEY yoki OPENROUTER_API_KEY qo'shishi kerak."
        })
      };
    }

    // 1. Google Gemini API orqali so'rov
    if (provider === "gemini") {
      if (!geminiKey) {
        return {
          statusCode: 400,
          headers: corsHeaders,
          body: JSON.stringify({
            error: "GEMINI_API_KEY serverga kiritilmagan. Boshqa modelni tanlang yoki Netlify sozlamalariga GEMINI_API_KEY qo'shing."
          })
        };
      }

      const geminiModel = model || "gemini-2.5-flash";
      const contents = messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: String(m.content || "") }]
      }));

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModel)}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [{ text: CREATOR_SYSTEM_PROMPT }]
            },
            contents,
            generationConfig: {
              temperature: 0.7,
              maxOutputTokens: 2048
            }
          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        const errMsg = data?.error?.message || "Gemini API xatoligi yuz berdi.";
        return {
          statusCode: response.status,
          headers: corsHeaders,
          body: JSON.stringify({ error: errMsg })
        };
      }

      const replyText =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text || "")
          .join("") || "Javob olinmadi.";

      return {
        statusCode: 200,
        headers: corsHeaders,
        body: JSON.stringify({ reply: replyText })
      };
    }

    // 2. OpenRouter API orqali so'rov (DeepSeek, Llama, Qwen, Gemma va boshqalar)
    if (!openrouterKey) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({
          error: "OPENROUTER_API_KEY serverga kiritilmagan. Hozircha Gemini modellarini tanlang yoki Netlify sozlamalariga OPENROUTER_API_KEY qo'shing."
        })
      };
    }

    const openrouterModel = model || "openrouter/free";
    const formattedMessages = [
      { role: "system", content: CREATOR_SYSTEM_PROMPT },
      ...messages.map((m) => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: String(m.content || "")
      }))
    ];

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${openrouterKey}`,
        "HTTP-Referer": "https://syncai.netlify.app",
        "X-Title": "SyncAI Hub"
      },
      body: JSON.stringify({
        model: openrouterModel,
        messages: formattedMessages,
        max_tokens: 2048,
        temperature: 0.7
      })
    });

    const data = await response.json();

    if (!response.ok) {
      const errMsg = data?.error?.message || "OpenRouter API xatoligi yuz berdi.";
      return {
        statusCode: response.status,
        headers: corsHeaders,
        body: JSON.stringify({ error: errMsg })
      };
    }

    const replyText =
      data?.choices?.[0]?.message?.content || "Javob olinmadi.";

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ reply: replyText })
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({
        error: "Server ichki xatoligi: " + (err.message || "Noma'lum xato")
      })
    };
  }
};
