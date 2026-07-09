(function () {
  const config = window.GAME_CONFIG || {};
  const elements = {
    connectionBadge: document.getElementById("connectionBadge"),
    phaseBadge: document.getElementById("phaseBadge"),
    modeValue: document.getElementById("modeValue"),
    stageValue: document.getElementById("stageValue"),
    modeCopy: document.getElementById("modeCopy"),
    lastUpdated: document.getElementById("lastUpdated"),
    startButton: document.getElementById("startButton"),
    stageButtons: Array.prototype.slice.call(document.querySelectorAll(".stage-button")),
    modeButtons: Array.prototype.slice.call(document.querySelectorAll(".mode-button")),
    directionInput: document.getElementById("directionInput"),
    directionCount: document.getElementById("directionCount"),
    sendDirectionButton: document.getElementById("sendDirectionButton"),
    playerMessageInput: document.getElementById("playerMessageInput"),
    messageCount: document.getElementById("messageCount"),
    sendMessageButton: document.getElementById("sendMessageButton"),
    message: document.getElementById("message")
  };

  const modeDetails = {
    safe: {
      label: "SAFE",
      copy: "The player view stays quiet, with the ghost held back."
    },
    watched: {
      label: "WATCHED",
      copy: "The room is watching. The player should keep moving."
    },
    ghost_close: {
      label: "GHOST CLOSE",
      copy: "The ghost is close. The player view will show heavier haunting effects."
    },
    inside: {
      label: "INSIDE",
      copy: "The ghost is in the room. The warning state is severe."
    },
    lost: {
      label: "LOST",
      copy: "The player is marked as gone. Use only for the final failure state."
    }
  };

  const stageDetails = {
    0: "NO STAGE",
    1: "AUDIO ENTRY",
    2: "IDENTITY",
    3: "DEATH",
    4: "KEYCARD",
    5: "MAINFRAME",
    6: "CB103",
    7: "WEAKNESS"
  };

  let client;
  let currentState = null;
  let busy = false;
  let messageDirty = false;
  let directionDirty = false;

  function setConnection(text, status) {
    elements.connectionBadge.textContent = text;
    elements.connectionBadge.dataset.status = status;
  }

  function setMessage(text) {
    elements.message.textContent = text;
  }

  function normalizeMode(value) {
    const mode = String(value || "safe").trim().toLowerCase();
    return modeDetails[mode] ? mode : "safe";
  }

  function normalizeStage(value) {
    const stage = Number(value) || 0;
    return Math.max(0, Math.min(7, stage));
  }

  function formatTime(value) {
    if (!value) return "never";
    return new Intl.DateTimeFormat([], {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit"
    }).format(new Date(value));
  }

  function setBusy(value) {
    busy = value;
    render(currentState);
  }

  function updateMessageCount() {
    elements.messageCount.textContent = `${elements.playerMessageInput.value.length}/3000`;
  }

  function updateDirectionCount() {
    elements.directionCount.textContent = `${elements.directionInput.value.length}/240`;
  }

  function render(row) {
    const state = row || {
      phase: "waiting",
      mode: "safe",
      stage: 0,
      player_message: "",
      direction_text: "",
      updated_at: null
    };
    const previousStage = currentState ? normalizeStage(currentState.stage) : null;
    const mode = normalizeMode(state.mode);
    const stage = normalizeStage(state.stage);
    const details = modeDetails[mode];
    const isRunning = state.phase === "running";
    const stageChanged = previousStage !== null && previousStage !== stage;

    currentState = state;
    elements.phaseBadge.textContent = isRunning ? "RUNNING" : "WAITING";
    elements.modeValue.textContent = isRunning ? details.label : "STANDBY";
    elements.stageValue.textContent = stage > 0 ? `Stage ${stage}: ${stageDetails[stage]}` : "Stage --";
    elements.modeCopy.textContent = isRunning ? details.copy : "Press Start before changing room mode or stage.";
    elements.lastUpdated.textContent = formatTime(state.updated_at);
    elements.startButton.disabled = busy;
    elements.sendMessageButton.disabled = busy;
    elements.sendDirectionButton.disabled = busy;
    elements.stageButtons.forEach(function (button) {
      const buttonStage = normalizeStage(button.dataset.stage);
      button.disabled = busy || !isRunning;
      button.dataset.active = buttonStage === stage ? "true" : "false";
      button.setAttribute("aria-pressed", buttonStage === stage ? "true" : "false");
    });
    elements.modeButtons.forEach(function (button) {
      const buttonMode = button.dataset.mode;
      button.disabled = busy || !isRunning;
      button.dataset.active = buttonMode === mode ? "true" : "false";
      button.setAttribute("aria-pressed", buttonMode === mode ? "true" : "false");
    });

    if (stageChanged || (!messageDirty && document.activeElement !== elements.playerMessageInput)) {
      elements.playerMessageInput.value = state.player_message || "";
      messageDirty = false;
    }
    if (!directionDirty && document.activeElement !== elements.directionInput) {
      elements.directionInput.value = state.direction_text || "";
    }
    updateMessageCount();
    updateDirectionCount();
  }

  async function fetchState() {
    const { data, error } = await client
      .from("game_state")
      .select("id, phase, mode, stage, player_message, direction_text, started_at, updated_at")
      .eq("id", "main")
      .single();

    if (error) throw error;
    render(data);
    setMessage(data.phase === "running" ? "Game running. Stage and mode controls are live." : "Press Start to begin.");
  }

  async function startGame() {
    if (busy) return;
    if (currentState && currentState.phase === "running") {
      const confirmed = window.confirm("Restart the active game, reset mode to Safe, and load Stage 1?");
      if (!confirmed) return;
    }

    try {
      messageDirty = false;
      setBusy(true);
      setMessage("Starting game...");
      const { data, error } = await client.rpc("start_game");
      if (error) throw error;
      render(data);
      setMessage("Game started. Stage 1 preset loaded.");
    } catch (error) {
      setMessage(error.message || "Could not start game.");
    } finally {
      setBusy(false);
    }
  }

  async function setGameStage(stage) {
    if (busy) return;
    if (!currentState || currentState.phase !== "running") {
      setMessage("Press Start before changing stage.");
      return;
    }

    const cleanStage = normalizeStage(stage);
    if (cleanStage < 1 || cleanStage > 7) return;

    try {
      messageDirty = false;
      setBusy(true);
      setMessage(`Loading Stage ${cleanStage} preset...`);
      const { data, error } = await client.rpc("set_game_stage", { p_stage: cleanStage });
      if (error) throw error;
      render(data);
      setMessage(`Stage ${cleanStage} loaded. Message preset sent.`);
    } catch (error) {
      setMessage(error.message || "Could not change stage.");
    } finally {
      setBusy(false);
    }
  }

  async function setGameMode(mode) {
    if (busy) return;
    if (!currentState || currentState.phase !== "running") {
      setMessage("Press Start before changing room mode.");
      return;
    }

    const cleanMode = normalizeMode(mode);
    const details = modeDetails[cleanMode];

    try {
      setBusy(true);
      setMessage(`Switching mode to ${details.label}...`);
      const { data, error } = await client.rpc("set_game_mode", { p_mode: cleanMode });
      if (error) throw error;
      render(data);
      setMessage(`Mode changed to ${details.label}.`);
    } catch (error) {
      setMessage(error.message || "Could not change room mode.");
    } finally {
      setBusy(false);
    }
  }

  async function sendDirectionText() {
    if (busy) return;

    try {
      setBusy(true);
      setMessage("Sending direction...");
      const { data, error } = await client.rpc("set_direction_text", {
        p_direction_text: elements.directionInput.value
      });
      if (error) throw error;
      directionDirty = false;
      render(data);
      setMessage("Direction sent to player topbar.");
    } catch (error) {
      setMessage(error.message || "Could not send direction.");
    } finally {
      setBusy(false);
    }
  }

  async function sendPlayerMessage() {
    if (busy) return;

    try {
      setBusy(true);
      setMessage("Sending message...");
      const { data, error } = await client.rpc("set_player_message", {
        p_message: elements.playerMessageInput.value
      });
      if (error) throw error;
      messageDirty = false;
      render(data);
      setMessage("Message sent to player view.");
    } catch (error) {
      setMessage(error.message || "Could not send message.");
    } finally {
      setBusy(false);
    }
  }

  function subscribe() {
    client
      .channel("controller-game-state")
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "game_state",
        filter: "id=eq.main"
      }, function (payload) {
        if (payload.new) render(payload.new);
      })
      .subscribe(function (status) {
        if (status === "SUBSCRIBED") setConnection("LIVE", "live");
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnection("RETRYING", "error");
        }
      });
  }

  async function init() {
    try {
      if (!window.supabase) throw new Error("Supabase client failed to load");
      if (!config.SUPABASE_URL || !config.SUPABASE_PUBLISHABLE_KEY) {
        throw new Error("Missing Supabase config");
      }

      client = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_PUBLISHABLE_KEY);
      elements.startButton.addEventListener("click", startGame);
      elements.stageButtons.forEach(function (button) {
        button.addEventListener("click", function () {
          setGameStage(button.dataset.stage);
        });
      });
      elements.modeButtons.forEach(function (button) {
        button.addEventListener("click", function () {
          setGameMode(button.dataset.mode);
        });
      });
      elements.directionInput.addEventListener("input", function () {
        directionDirty = true;
        updateDirectionCount();
      });
      elements.sendDirectionButton.addEventListener("click", sendDirectionText);
      elements.playerMessageInput.addEventListener("input", function () {
        messageDirty = true;
        updateMessageCount();
      });
      elements.sendMessageButton.addEventListener("click", sendPlayerMessage);

      await fetchState();
      subscribe();
      setInterval(function () {
        fetchState().catch(function () {
          setConnection("RETRYING", "error");
        });
      }, 15000);
    } catch (error) {
      setConnection("OFFLINE", "error");
      setMessage(error.message || "Controller failed to initialize.");
      render({ phase: "waiting", mode: "safe", stage: 0, direction_text: "", updated_at: null });
    }
  }

  init();
})();
