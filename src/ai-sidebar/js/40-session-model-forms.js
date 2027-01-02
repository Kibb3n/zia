    // ----- model forms (used by the model manager and the setup guide) -----
    // The top of one: whose it is, what to do, and where to get a key
    function formHead(logo, title, text, keyLabel, keyUrl) {
      const known = !!LOGOS[logo];
      const tile = h(
        "span",
        { className: "zia-ai-onb-tile" + (known ? " zia-ai-logo" : "") },
        known ? logoSvg(logo) : icon(logo)
      );
      if (LOGOS[logo]?.c) {
        tile.style.color = LOGOS[logo].c;
      }
      return h(
        "div",
        { className: "zia-ai-form-head" },
        tile,
        h("h1", { className: "zia-ai-onb-hero", textContent: title }),
        ...(text ? [h("p", { className: "zia-ai-onb-sub", textContent: text })] : []),
        ...(keyUrl
          ? [h("button", { className: "zia-ai-btn", textContent: keyLabel, onclick: () => openLink(keyUrl) })]
          : [])
      );
    }
    // A label with what it's for right under it, set apart from the next one
    const formField = (label, ...kids) =>
      h("div", { className: "zia-ai-form-field" }, h("label", { textContent: label }), ...kids);
    const formLine = (...kids) => h("div", { className: "zia-ai-form-line" }, ...kids);
    // Gemini: just a key. The newest Flash/Pro is picked for you (or choose an exact model after checking the key).
    function renderGeminiForm(body, m, done, cancel) {
      const key = h("input", { type: "password", value: m?.key || "", placeholder: "Paste your Gemini API key" });
      const status = h("div", { className: "zia-ai-note" });
      const found = h("div", { className: "zia-ai-found" });
      const seg = h("div", { className: "zia-ai-seg" });
      let variant = m?.model || "flash";
      const paintSeg = () =>
        seg.replaceChildren(
          ...[
            ["flash", "Flash · fast"],
            ["pro", "Pro · smartest"],
            ["flash-lite", "Flash-Lite · cheapest"],
          ].map(([v, l]) =>
            h("button", {
              className: "zia-ai-chip" + (variant === v ? " on" : ""),
              textContent: l,
              onclick: () => {
                variant = v;
                status.textContent = "";
                paintSeg();
              },
            })
          )
        );
      paintSeg();
      const check = h("button", {
        className: "zia-ai-btn",
        textContent: "Check key",
        onclick: async () => {
          const k = key.value.trim();
          if (!k) {
            key.focus();
            status.textContent = "Paste your API key first.";
            return;
          }
          check.disabled = true;
          status.textContent = "Checking…";
          found.replaceChildren();
          try {
            const ids = await geminiList(k);
            status.textContent = ids.length
              ? `Key works. ${ids.length} models available. Or tap an exact model:`
              : "Key works, but no chat models were listed.";
            found.replaceChildren(
              ...ids.slice(0, 40).map((id) =>
                h("button", {
                  className: "zia-ai-chip",
                  textContent: id,
                  title: id,
                  onclick: () => {
                    variant = id;
                    status.textContent = "Using " + id;
                    paintSeg();
                  },
                })
              )
            );
          } catch (e) {
            status.textContent = "That key didn't work (" + String(e.message || e).slice(0, 120) + ").";
          }
          check.disabled = false;
        },
      });
      const save = h("button", {
        className: "zia-ai-btn zia-ai-primary",
        textContent: "Save",
        onclick: async () => {
          const k = key.value.trim();
          if (!k) {
            key.focus();
            status.textContent = "Paste your API key first.";
            return;
          }
          const nice =
            { flash: "Gemini Flash", pro: "Gemini Pro", "flash-lite": "Gemini Flash-Lite" }[variant] || variant;
          const entry = {
            id: m?.id || "m" + Date.now().toString(36),
            type: "gemini",
            name: m?.name || nice,
            base: GEMINI_BASE,
            model: variant,
            key: k,
            small: false,
            vision: true,
          };
          await saveModel(entry);
          done(entry);
        },
      });
      body.replaceChildren(
        h(
          "div",
          { className: "zia-ai-form zia-ai-model-form" },
          formHead(
            "gemini",
            m?.name || "Google Gemini",
            "Sign in to Google AI Studio with your existing Google account, create a Gemini API key, and paste it here. The newest model of the kind you pick is used automatically.",
            "Get a free key",
            "https://aistudio.google.com/apikey"
          ),
          formField(
            "API key",
            formLine(key, check),
            h("div", {
              className: "zia-ai-note",
              textContent: "Saved in your Firefox profile folder, not sent anywhere except to Google.",
            })
          ),
          formField("Which kind", seg, status, found),
          h(
            "div",
            { className: "zia-ai-form-foot" },
            h("button", { className: "zia-ai-btn", textContent: "Cancel", onclick: cancel }),
            save
          )
        )
      );
      key.focus();
    }
    // Common model form for direct provider APIs and OpenAI-compatible servers.
    function renderCustomForm(body, m, done, cancel, preset = {}) {
      const type = m?.type || preset.type || "openai";
      const name = h("input", {
        type: "text",
        value: m?.name || preset.name || "",
        placeholder: "e.g. Llama 3.1 (Ollama)",
      });
      const base = h("input", {
        type: "text",
        value: m?.base || preset.base || "",
        placeholder: "http://localhost:11434/v1",
        disabled: type === "anthropic",
      });
      const mid = h("input", {
        type: "text",
        value: m?.model || preset.model || "",
        placeholder: preset.model ? `Default: ${preset.model}` : "Choose from the model list",
      });
      const key = h("input", {
        type: "password",
        value: m?.key || preset.key || "",
        placeholder: type === "anthropic" || preset.requiresKey ? "Paste your API key" : "Only if the server needs one",
      });
      const small = h("input", { type: "checkbox", checked: m ? !!m.small : !!preset.small });
      const vision = h("input", { type: "checkbox", checked: m ? !!m.vision : !!preset.vision });
      const reasoning = h("input", { type: "checkbox", checked: m ? !!m.reasoning : !!preset.reasoning });
      const status = h("div", { className: "zia-ai-note" });
      const found = h("div", { className: "zia-ai-found" });
      const find = h("button", {
        className: "zia-ai-btn",
        textContent: "Find models",
        title: "List models available to this API key or server",
        onclick: async () => {
          const b = normBase(base.value);
          if (!/^https?:\/\//i.test(b)) {
            base.focus();
            status.textContent = "Enter the server address first (starting with http:// or https://).";
            return;
          }
          if ((type === "anthropic" || preset.requiresKey) && !key.value.trim()) {
            key.focus();
            status.textContent = "Paste your API key first.";
            return;
          }
          find.disabled = true;
          status.textContent = "Looking…";
          found.replaceChildren();
          try {
            const k = key.value.trim();
            const headers =
              type === "anthropic"
                ? {
                    "x-api-key": k,
                    "anthropic-version": "2023-06-01",
                    "anthropic-dangerous-direct-browser-access": "true",
                  }
                : k
                  ? { authorization: `Bearer ${k}`, "x-api-key": k }
                  : {};
            const url = type === "anthropic" ? b + "/models?limit=1000" : b + "/models";
            const j = JSON.parse(await httpGet(url, headers));
            const ids = (Array.isArray(j) ? j : j.data || j.models || [])
              .map((x) => (typeof x === "string" ? x : x.id || x.name || x.model))
              .filter(Boolean)
              .slice(0, 80);
            status.textContent = ids.length
              ? "Tap a model to use it:"
              : "No models were listed. Type a model ID yourself.";
            found.replaceChildren(
              ...ids.map((id) =>
                h("button", {
                  className: "zia-ai-chip",
                  textContent: id,
                  title: id,
                  onclick: () => {
                    mid.value = id;
                    if (!name.value.trim()) {
                      name.value = preset.name || id;
                    }
                  },
                })
              )
            );
          } catch (e) {
            status.textContent =
              "Couldn't list models (" +
              String(e.message || e).slice(0, 120) +
              "). You can still type a model ID yourself.";
          }
          find.disabled = false;
        },
      });
      const save = h("button", {
        className: "zia-ai-btn zia-ai-primary",
        textContent: "Save model",
        onclick: async () => {
          const b = normBase(base.value),
            mi = mid.value.trim(),
            k = key.value.trim();
          if (!/^https?:\/\//i.test(b)) {
            base.focus();
            status.textContent = "The server address must start with http:// or https://.";
            return;
          }
          if (!mi) {
            mid.focus();
            status.textContent = "Choose a model or enter its model ID.";
            return;
          }
          if ((type === "anthropic" || preset.requiresKey) && !k) {
            key.focus();
            status.textContent = "Paste your API key first.";
            return;
          }
          const entry = {
            id: m?.id || "m" + Date.now().toString(36),
            type,
            name: (name.value.trim() || mi).slice(0, 40),
            base: b,
            model: mi,
            key: k,
            small: small.checked,
            vision: vision.checked,
            reasoning: reasoning.checked,
          };
          await saveModel(entry);
          done(entry);
        },
      });
      body.replaceChildren(
        h(
          "div",
          { className: "zia-ai-form zia-ai-model-form" },
          formHead(
            preset.logo || "plus",
            m?.name || preset.name || "Add a model",
            preset.description,
            preset.keyLabel || "Get an API key",
            preset.keyUrl
          ),
          formField("Name", name),
          formField(type === "anthropic" ? "Anthropic API" : "Server address (OpenAI-compatible)", base),
          formField("Model", formLine(mid, find), status, found),
          formField(
            "API key",
            key,
            h("div", {
              className: "zia-ai-note",
              textContent: "The key is saved in your Firefox profile and sent only to this provider.",
            })
          ),
          h(
            "div",
            { className: "zia-ai-form-field zia-ai-form-checks" },
            h(
              "label",
              { className: "zia-ai-check" },
              small,
              h("span", {
                textContent: "Small context window (for on-device or local models limited to about 4K tokens)",
              })
            ),
            h("label", { className: "zia-ai-check" }, vision, h("span", { textContent: "Can read images" })),
            ...(type === "anthropic"
              ? []
              : [
                  h(
                    "label",
                    { className: "zia-ai-check" },
                    reasoning,
                    h("span", { textContent: "Reasoning model (sends the Effort setting to it)" })
                  ),
                ])
          ),
          h(
            "div",
            { className: "zia-ai-form-foot" },
            h("button", { className: "zia-ai-btn", textContent: "Cancel", onclick: cancel }),
            save
          )
        )
      );
      name.focus();
    }
    const CLAUDE_PRESET = {
      type: "anthropic",
      logo: "claude",
      name: "Claude",
      base: "https://api.anthropic.com",
      vision: true,
      requiresKey: true,
      keyUrl: "https://console.anthropic.com/settings/keys",
      keyLabel: "Get a Claude API key",
      description: "Connect with an Anthropic API key, then list the Claude models available to your account.",
    };
    const OPENAI_PRESET = {
      type: "openai",
      logo: "openai",
      name: "OpenAI / ChatGPT API",
      base: "https://api.openai.com/v1",
      requiresKey: true,
      keyUrl: "https://platform.openai.com/api-keys",
      keyLabel: "Get an OpenAI API key",
      description: "Use the OpenAI API with a platform API key. A ChatGPT subscription by itself is not an API key.",
    };
    const DEEPSEEK_PRESET = {
      type: "openai",
      logo: "deepseek",
      name: "DeepSeek",
      base: "https://api.deepseek.com/v1",
      model: "deepseek-flash",
      requiresKey: true,
      keyUrl: "https://platform.deepseek.com/api_keys",
      keyLabel: "Get a DeepSeek API key",
      description:
        "The current DeepSeek Flash model is prefilled; use Find models to see the models enabled for your key.",
    };
    const OLLAMA_PRESET = {
      type: "openai",
      logo: "ollama",
      name: "Ollama",
      base: "http://localhost:11434/v1",
      keyUrl: "https://ollama.com/download",
      keyLabel: "Get Ollama",
      description: `Start Ollama on ${THIS_DEVICE}, then use Find models to select a model you have pulled locally.`,
    };

    // ----- model manager sheet -----
    function openModels() {
      const body = h("div", { className: "zia-ai-sheet-body" });
      openSheet("Models", body);
      const row = (m) =>
        h(
          "div",
          {
            className: "zia-ai-row-item",
            onclick: () => {
              closeSheet();
              pickModel(m);
            },
          },
          h(
            "div",
            { className: "zia-ai-row-main" },
            h("div", {
              className: "zia-ai-row-title",
              textContent: m.name + (m.id === activeModel().id ? "  ·  in use" : ""),
            }),
            h("div", {
              className: "zia-ai-row-sub",
              textContent: m.builtin && !m.pcc
                ? `${m.model} · set up in Zia's settings`
                : modelSub(m),
            })
          ),
          ...(m.builtin
            ? []
            : [
                h(
                  "button",
                  {
                    className: "zia-ai-icon",
                    title: "Edit",
                    onclick: (e) => {
                      e.stopPropagation();
                      edit(m);
                    },
                  },
                  icon("edit")
                ),
                h(
                  "button",
                  {
                    className: "zia-ai-icon",
                    title: "Delete",
                    onclick: (e) => {
                      e.stopPropagation();
                      if (!sureToDelete("Delete Model", `Delete “${m.name}”? If it has an API key, that goes too.`)) {
                        return;
                      }
                      if (pref("activemodel", defaultModelId()) === m.id) {
                        setPref("activemodel", HAS_APPLE ? "apple" : "");
                      }
                      store.saveModels(store.models().filter((x) => x.id !== m.id)).then(() => {
                        refreshModel();
                        paint();
                      });
                    },
                  },
                  icon("trash")
                ),
              ])
        );
      const paint = () => {
        const mine = allModels().filter((m) => !m.builtin);
        body.replaceChildren(
          h(
            "div",
            { className: "zia-ai-seg" },
            h("button", {
              className: "zia-ai-btn",
              textContent: "＋ Gemini",
              onclick: () => renderGeminiForm(body, null, paint, paint),
            }),
            h("button", {
              className: "zia-ai-btn",
              textContent: "＋ Claude",
              onclick: () => renderCustomForm(body, null, paint, paint, CLAUDE_PRESET),
            }),
            h("button", {
              className: "zia-ai-btn",
              textContent: "＋ OpenAI / ChatGPT",
              onclick: () => renderCustomForm(body, null, paint, paint, OPENAI_PRESET),
            }),
            h("button", {
              className: "zia-ai-btn",
              textContent: "＋ DeepSeek",
              onclick: () => renderCustomForm(body, null, paint, paint, DEEPSEEK_PRESET),
            }),
            h("button", {
              className: "zia-ai-btn",
              textContent: "＋ Ollama",
              onclick: () => renderCustomForm(body, null, paint, paint, OLLAMA_PRESET),
            }),
            h("button", {
              className: "zia-ai-btn",
              textContent: "＋ Other",
              onclick: () => renderCustomForm(body, null, paint, paint),
            })
          ),
          h("div", { className: "zia-ai-menu-sep", textContent: "Your models" }),
          ...(mine.length
            ? mine.map(row)
            : [
                h("div", {
                  className: "zia-ai-note",
                  textContent:
                    "Nothing yet. Choose a provider above, or connect any OpenAI-compatible server. Then switch models from the top of the sidebar.",
                }),
              ]),
          ...(HAS_APPLE
            ? [h("div", { className: "zia-ai-menu-sep", textContent: "Built in" }), ...allModels().filter((m) => m.builtin).map(row)]
            : [])
        );
      };
      const edit = (m) =>
        m.type === "gemini"
          ? renderGeminiForm(body, m, paint, paint)
          : renderCustomForm(body, m, paint, paint, m.type === "anthropic" ? CLAUDE_PRESET : {});
      paint();
    }

