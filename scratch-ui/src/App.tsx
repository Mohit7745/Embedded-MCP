import { useState, useEffect, useRef } from "react";
import { 
  Play, 
  Square, 
  Usb, 
  Cpu, 
  MessageSquare, 
  Code, 
  Terminal, 
  Copy, 
  Check, 
  Sliders, 
  Info,
  HelpCircle,
  Sparkles
} from "lucide-react";
import BlocklyWorkspace, { ESP32_PINS } from "./BlocklyWorkspace";
import mqtt from "mqtt";
import "./App.css";

interface PinState {
  mode: "INPUT" | "OUTPUT" | "INPUT_PULLUP" | "NONE";
  val: number; // 0/1 for digital, 0-4095 for analog, 0-255 for PWM
}

interface ChatMessage {
  sender: "user" | "assistant";
  text: string;
  mcpCalls?: { tool: string; args: any; response?: string }[];
}

export default function App() {
  // Blockly generated codes
  const [jsCode, setJsCode] = useState("");
  const [cppCode, setCppCode] = useState("");
  const [pyCode, setPyCode] = useState("");
  
  // Tabs
  const [centerTab, setCenterTab] = useState<"simulator" | "terminal">("simulator");
  const [rightTab, setRightTab] = useState<"code" | "mcp">("code");
  const [copiedType, setCopiedType] = useState<"cpp" | "py" | null>(null);

  // Connection State
  const [connectionStatus, setConnectionStatus] = useState<"disconnected" | "connected" | "connecting">("disconnected");
  const [availablePorts, setAvailablePorts] = useState<any[]>([]);
  const [selectedPort, setSelectedPort] = useState("");

  // Live Execution State
  const [isRunning, setIsRunning] = useState(false);
  const isRunningRef = useRef(false);

  // Pin States for Visual Simulator
  const [pinStates, setPinStates] = useState<Record<number, PinState>>({});
  const pinStatesRef = useRef<Record<number, PinState>>({});

  // Hardware Connection References
  const serialPortRef = useRef<any>(null);
  const readerRef = useRef<any>(null);
  const mqttClientRef = useRef<any>(null);

  // Workspace reference to trigger updates or inspect blocks
  const workspaceRef = useRef<any>(null);

  // Console Logs
  const [logs, setLogs] = useState<{ id: number; text: string; type: "info" | "in" | "out" | "err" }[]>([]);
  const logCounter = useRef(0);

  // AI Assistant Chat State
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([
    {
      sender: "assistant",
      text: "Hello! I am your AI Hardware Assistant. I can use the Model Context Protocol (MCP) server tools to control the ESP32. Try clicking one of the quick prompts below to see me in action!",
    }
  ]);
  const [chatInput, setChatInput] = useState("");
  const [isAiThinking, setIsAiThinking] = useState(false);

  // Keep pinStatesRef updated for async execution callbacks
  useEffect(() => {
    pinStatesRef.current = pinStates;
  }, [pinStates]);

  // Append logs helper
  const appendLog = (text: string, type: "info" | "in" | "out" | "err" = "info") => {
    const timestamp = new Date().toLocaleTimeString();
    setLogs(prev => [
      ...prev,
      { id: logCounter.current++, text: `[${timestamp}] ${text}`, type }
    ].slice(-100)); // Limit to last 100 logs
  };

  // Scan for USB serial devices on mount (if Web Serial supported)
  useEffect(() => {
    if ("serial" in navigator) {
      appendLog("Web Serial is supported in this browser. You can connect your ESP32 directly!", "info");
      // Check if ports already authorized
      (navigator as any).serial.getPorts().then((ports: any[]) => {
        setAvailablePorts(ports);
        if (ports.length > 0) {
          setSelectedPort("authorized-0");
        }
      });
    } else {
      appendLog("Web Serial is not supported. Use Google Chrome, Edge, or Opera for direct hardware connection.", "err");
    }

    // Initialize MQTT Client for AI/Hardware integration via Cloud Broker
    const client = mqtt.connect("ws://broker.hivemq.com:8000/mqtt");
    
    client.on("connect", () => {
      console.log("Connected to HiveMQ MQTT Broker");
      appendLog("Connected to Cloud MQTT Broker for AI integration.", "info");
      client.subscribe("gemini/hardware/led");
      client.subscribe("gemini/hardware/servo");
    });
    
    client.on("message", (topic, message) => {
      const msg = message.toString();
      appendLog(`MQTT RX [${topic}]: ${msg}`, "in");
      
      if (topic === "gemini/hardware/led") {
        const val = msg === "ON" ? 1 : 0;
        setPinStates(prev => ({ ...prev, 2: { mode: prev[2]?.mode || "OUTPUT", val } }));
      } else if (topic === "gemini/hardware/servo") {
        const val = parseInt(msg);
        // Map servo to a PWM pin (e.g. Pin 4)
        setPinStates(prev => ({ ...prev, 4: { mode: prev[4]?.mode || "OUTPUT", val } }));
      }
    });
    
    client.on("error", (err) => {
      console.error("MQTT Error:", err);
    });

    mqttClientRef.current = client;

    return () => {
      client.end();
    };
  }, []);

  // Web Serial connection handlers
  const handleConnectUSB = async () => {
    try {
      if (!("serial" in navigator)) {
        alert("Web Serial not supported on this browser.");
        return;
      }
      setConnectionStatus("connecting");
      appendLog("Requesting Serial Port authorization...", "info");
      const port = await (navigator as any).serial.requestPort();
      await port.open({ baudRate: 115200 });
      serialPortRef.current = port;
      setConnectionStatus("connected");
      appendLog("Connected successfully to ESP32 via USB Serial!", "info");
      
      // Start reading serial logs
      readSerialLoop();
    } catch (err: any) {
      setConnectionStatus("disconnected");
      appendLog(`Failed to connect: ${err.message}`, "err");
    }
  };

  const handleDisconnect = async () => {
    try {
      if (readerRef.current) {
        await readerRef.current.cancel();
      }
      if (serialPortRef.current) {
        await serialPortRef.current.close();
      }
      serialPortRef.current = null;
      setConnectionStatus("disconnected");
      appendLog("Disconnected from ESP32 serial.", "info");
    } catch (err: any) {
      appendLog(`Disconnect error: ${err.message}`, "err");
    }
  };

  // Loop to continuously read incoming messages from the board
  const readSerialLoop = async () => {
    const textDecoder = new TextDecoder();
    while (serialPortRef.current && serialPortRef.current.readable) {
      try {
        const reader = serialPortRef.current.readable.getReader();
        readerRef.current = reader;
        let buffer = "";
        
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          
          buffer += textDecoder.decode(value);
          let boundary = buffer.indexOf("\n");
          while (boundary !== -1) {
            const line = buffer.substring(0, boundary).trim();
            buffer = buffer.substring(boundary + 1);
            if (line) {
              appendLog(`RX: ${line}`, "in");
              // Fire listeners if any transaction is waiting
              dispatchSerialLine(line);
            }
            boundary = buffer.indexOf("\n");
          }
        }
      } catch (err: any) {
        appendLog(`Serial read error: ${err.message}`, "err");
        break;
      }
    }
  };

  // Transaction system for serial communication
  const serialListeners = new Set<(line: string) => void>();
  const serialQueue: { cmd: string; resolve: (res: string) => void; reject: (err: any) => void }[] = [];
  let serialQueueRunning = false;

  const dispatchSerialLine = (line: string) => {
    for (const listener of serialListeners) {
      listener(line);
    }
  };

  const sendSerialCommand = (cmd: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      serialQueue.push({ cmd, resolve, reject });
      processSerialQueue();
    });
  };

  const processSerialQueue = async () => {
    if (serialQueueRunning || serialQueue.length === 0) return;
    serialQueueRunning = true;

    while (serialQueue.length > 0) {
      const { cmd, resolve, reject } = serialQueue.shift()!;
      try {
        const res = await executeSerialCommandDirectly(cmd);
        resolve(res);
      } catch (err) {
        reject(err);
      }
    }

    serialQueueRunning = false;
  };

  const executeSerialCommandDirectly = (cmd: string): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!serialPortRef.current) {
        return reject(new Error("Serial port not connected."));
      }

      const timeout = setTimeout(() => {
        cleanup();
        reject(new Error(`Command timeout: ${cmd}`));
      }, 4000);

      const onData = (line: string) => {
        const cmdParts = cmd.split(" ");
        const cmdWord = cmdParts[0].toUpperCase();
        if (
          line.startsWith(`OK ${cmdWord}`) ||
          line.startsWith(`VALUE ${cmdWord}`) ||
          line.startsWith(`ERROR ${cmdWord}`) ||
          (cmdWord === "PING" && line === "PONG") ||
          line.startsWith("ERROR")
        ) {
          cleanup();
          resolve(line);
        }
      };

      function cleanup() {
        clearTimeout(timeout);
        serialListeners.delete(onData);
      }

      serialListeners.add(onData);

      // Write code to serial
      const encoder = new TextEncoder();
      const writer = serialPortRef.current.writable.getWriter();
      writer.write(encoder.encode(cmd + "\n")).then(() => {
        writer.releaseLock();
      }).catch((err: any) => {
        writer.releaseLock();
        cleanup();
        reject(err);
      });

      appendLog(`TX: ${cmd}`, "out");
    });
  };

  // Run the Blockly code in browser workspace (with simulator support)
  const handleRunCode = async () => {
    if (isRunning) return;
    setIsRunning(true);
    isRunningRef.current = true;
    appendLog("Starting Blockly program...", "info");

    // Init pinStates
    const initialPins: Record<number, PinState> = {};
    ESP32_PINS.forEach(p => {
      initialPins[p.val] = { mode: "NONE", val: 0 };
    });
    setPinStates(initialPins);

    // Setup simulated ESP32 functions
    const esp32 = {
      isRunning: () => isRunningRef.current,
      pinMode: async (pin: number, mode: "INPUT" | "OUTPUT" | "INPUT_PULLUP") => {
        setPinStates(prev => ({
          ...prev,
          [pin]: { ...prev[pin], mode }
        }));
        appendLog(`pinMode(${pin}, ${mode})`, "out");
        if (serialPortRef.current) {
          const modeNum = mode === "OUTPUT" ? 1 : mode === "INPUT" ? 0 : 2;
          await sendSerialCommand(`MODE ${pin} ${modeNum}`);
        }
      },
      digitalWrite: async (pin: number, val: number) => {
        setPinStates(prev => ({
          ...prev,
          [pin]: { ...prev[pin], val }
        }));
        appendLog(`digitalWrite(${pin}, ${val})`, "out");

        // Publish to MQTT to control external hardware scripts (e.g. Gemini AI script)
        if (pin === 2 && mqttClientRef.current) {
          const stateStr = val === 1 ? "ON" : "OFF";
          mqttClientRef.current.publish("gemini/hardware/led", stateStr);
        }

        if (serialPortRef.current) {
          await sendSerialCommand(`DWRITE ${pin} ${val}`);
        }
      },
      digitalRead: async (pin: number) => {
        let val = 0;
        if (serialPortRef.current) {
          const res = await sendSerialCommand(`DREAD ${pin}`);
          const parts = res.split(" ");
          val = parseInt(parts[parts.length - 1]) || 0;
        } else {
          val = pinStatesRef.current[pin]?.val || 0;
        }
        appendLog(`digitalRead(${pin}) -> ${val}`, "in");
        return val;
      },
      analogWrite: async (pin: number, val: number) => {
        setPinStates(prev => ({
          ...prev,
          [pin]: { ...prev[pin], val }
        }));
        appendLog(`analogWrite(${pin}, ${val})`, "out");

        // Publish to MQTT to control external servo motors
        if (mqttClientRef.current) {
          mqttClientRef.current.publish("gemini/hardware/servo", val.toString());
        }

        if (serialPortRef.current) {
          await sendSerialCommand(`AWRITE ${pin} ${val}`);
        }
      },
      analogRead: async (pin: number) => {
        let val = 0;
        if (serialPortRef.current) {
          const res = await sendSerialCommand(`AREAD ${pin}`);
          const parts = res.split(" ");
          val = parseInt(parts[parts.length - 1]) || 0;
        } else {
          val = pinStatesRef.current[pin]?.val || 2048; // mid-range simulated
        }
        appendLog(`analogRead(${pin}) -> ${val}`, "in");
        return val;
      },
      delay: async (ms: number) => {
        await new Promise(resolve => setTimeout(resolve, ms));
      },
      print: async (text: any) => {
        appendLog(`PRINT: ${text}`, "info");
      }
    };

    try {
      // Evaluate generated Javascript code asynchronously
      const executor = new Function("esp32", `
        return (async () => {
          ${jsCode}
        })();
      `);
      await executor(esp32);
    } catch (e: any) {
      appendLog(`Execution error: ${e.message}`, "err");
    } finally {
      setIsRunning(false);
      isRunningRef.current = false;
      appendLog("Program ended.", "info");
    }
  };

  const handleStopCode = () => {
    isRunningRef.current = false;
    setIsRunning(false);
    appendLog("Program force stopped by user.", "info");
  };

  // Helper to copy code to clipboard
  const handleCopy = (code: string, type: "cpp" | "py") => {
    navigator.clipboard.writeText(code);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  };

  // Simulated AI agent that performs MCP calls to control simulated / real hardware
  const handleAiCommand = async (command: string) => {
    if (isAiThinking) return;
    setIsAiThinking(true);
    
    // Add user message
    setChatMessages(prev => [...prev, { sender: "user", text: command }]);
    setChatInput("");

    // Simulate AI thinking and executing MCP tools
    setTimeout(async () => {
      let responseText = "";
      const mcpCallsList: { tool: string; args: any; response?: string }[] = [];

      const query = command.toLowerCase();

      // Setup simulated execution function
      const callTool = async (tool: string, args: any) => {
        const callItem = { tool, args };
        mcpCallsList.push(callItem);
        
        // Execute tool action in simulator/hardware
        let responseStr = "OK";
        const pin = args.pin;
        const value = args.value;
        const mode = args.mode;

        if (tool === "pin_mode") {
          setPinStates(prev => ({
            ...prev,
            [pin]: { ...prev[pin], mode, val: prev[pin]?.val || 0 }
          }));
          if (serialPortRef.current) {
            const modeNum = mode === "OUTPUT" ? 1 : mode === "INPUT" ? 0 : 2;
            responseStr = await sendSerialCommand(`MODE ${pin} ${modeNum}`);
          } else {
            responseStr = `OK MODE ${pin} ${mode === "OUTPUT" ? 1 : 0}`;
          }
        } else if (tool === "digital_write") {
          setPinStates(prev => ({
            ...prev,
            [pin]: { ...prev[pin], val: value }
          }));
          if (serialPortRef.current) {
            responseStr = await sendSerialCommand(`DWRITE ${pin} ${value}`);
          } else {
            responseStr = `OK DWRITE ${pin} ${value}`;
          }
        } else if (tool === "digital_read") {
          let val = 0;
          if (serialPortRef.current) {
            const res = await sendSerialCommand(`DREAD ${pin}`);
            const parts = res.split(" ");
            val = parseInt(parts[parts.length - 1]) || 0;
          } else {
            val = pinStatesRef.current[pin]?.val || 0;
          }
          responseStr = `VALUE DREAD ${pin} ${val}`;
        } else if (tool === "analog_write") {
          setPinStates(prev => ({
            ...prev,
            [pin]: { ...prev[pin], val: value }
          }));
          if (serialPortRef.current) {
            responseStr = await sendSerialCommand(`AWRITE ${pin} ${value}`);
          } else {
            responseStr = `OK AWRITE ${pin} ${value}`;
          }
        } else if (tool === "analog_read") {
          let val = 0;
          if (serialPortRef.current) {
            const res = await sendSerialCommand(`AREAD ${pin}`);
            const parts = res.split(" ");
            val = parseInt(parts[parts.length - 1]) || 0;
          } else {
            val = pinStatesRef.current[pin]?.val || 1024;
          }
          responseStr = `VALUE AREAD ${pin} ${val}`;
        } else if (tool === "ping") {
          if (serialPortRef.current) {
            responseStr = await sendSerialCommand(`PING`);
          } else {
            responseStr = "PONG";
          }
        }

        callItem.response = responseStr;
        // Trigger UI update for logs
        setChatMessages(prev => [...prev]);
        await new Promise(r => setTimeout(r, 600)); // visual delay
      };

      try {
        if (query.includes("blink") || query.includes("flash")) {
          responseText = "I will configure Pin 2 (onboard LED) as an OUTPUT and cycle it HIGH and LOW to blink it.";
          setChatMessages(prev => [...prev, { sender: "assistant", text: responseText, mcpCalls: mcpCallsList }]);
          
          await callTool("pin_mode", { pin: 2, mode: "OUTPUT" });
          await callTool("digital_write", { pin: 2, value: 1 });
          await new Promise(r => setTimeout(r, 500));
          await callTool("digital_write", { pin: 2, value: 0 });
          await new Promise(r => setTimeout(r, 500));
          await callTool("digital_write", { pin: 2, value: 1 });
          await new Promise(r => setTimeout(r, 500));
          await callTool("digital_write", { pin: 2, value: 0 });

          responseText += " Blinking operation completed successfully!";
        } else if (query.includes("turn on") || query.includes("enable led") || query.includes("led high")) {
          // Parse pin number, default 2
          const match = query.match(/pin\s*(\d+)/);
          const pin = match ? parseInt(match[1]) : 2;
          
          responseText = `Configuring Pin ${pin} as OUTPUT and setting it HIGH.`;
          setChatMessages(prev => [...prev, { sender: "assistant", text: responseText, mcpCalls: mcpCallsList }]);
          
          await callTool("pin_mode", { pin, mode: "OUTPUT" });
          await callTool("digital_write", { pin, value: 1 });

          responseText = `Pin ${pin} is now set to HIGH!`;
        } else if (query.includes("turn off") || query.includes("disable led") || query.includes("led low")) {
          const match = query.match(/pin\s*(\d+)/);
          const pin = match ? parseInt(match[1]) : 2;
          
          responseText = `Setting Pin ${pin} to LOW.`;
          setChatMessages(prev => [...prev, { sender: "assistant", text: responseText, mcpCalls: mcpCallsList }]);
          
          await callTool("digital_write", { pin, value: 0 });

          responseText = `Pin ${pin} is now turned OFF.`;
        } else if (query.includes("analog") || query.includes("adc") || query.includes("read pin")) {
          const match = query.match(/pin\s*(\d+)/);
          const pin = match ? parseInt(match[1]) : 34;

          responseText = `Reading current ADC value from Pin ${pin}...`;
          setChatMessages(prev => [...prev, { sender: "assistant", text: responseText, mcpCalls: mcpCallsList }]);
          
          await callTool("analog_read", { pin });
          
          const finalVal = mcpCallsList[mcpCallsList.length - 1].response?.split(" ").pop() || "0";
          responseText = `The analog reading on Pin ${pin} is ${finalVal}.`;
        } else if (query.includes("dim") || query.includes("pwm") || query.includes("brightness")) {
          const match = query.match(/pin\s*(\d+)/);
          const pin = match ? parseInt(match[1]) : 2;
          const valMatch = query.match(/val(?:ue)?\s*(\d+)/) || query.match(/to\s*(\d+)/);
          const value = valMatch ? parseInt(valMatch[1]) : 128;

          responseText = `Setting Pin ${pin} PWM duty cycle to ${value} (range 0-255).`;
          setChatMessages(prev => [...prev, { sender: "assistant", text: responseText, mcpCalls: mcpCallsList }]);
          
          await callTool("pin_mode", { pin, mode: "OUTPUT" });
          await callTool("analog_write", { pin, value });

          responseText = `Pin ${pin} duty cycle is configured to ${value}.`;
        } else {
          responseText = "I'm not sure how to handle that custom hardware request directly. Try asking 'Blink the blue LED', 'Turn on Pin 12', 'Turn off Pin 2', or 'Analog read Pin 34'.";
        }

        setChatMessages(prev => {
          const next = [...prev];
          const lastIndex = next.findLastIndex(m => m.sender === "assistant" && m.mcpCalls === mcpCallsList);
          if (lastIndex !== -1) {
            next[lastIndex] = { ...next[lastIndex], text: responseText };
          }
          return next;
        });
      } catch (err: any) {
        responseText = `Failed tool execution: ${err.message}`;
      } finally {
        setIsAiThinking(false);
      }
    }, 4000);
  };

  // Helper to adjust simulated values (sliders for analog inputs, checkbox for digital inputs)
  const handleSimulatedValChange = (pinVal: number, value: number) => {
    setPinStates(prev => ({
      ...prev,
      [pinVal]: {
        mode: prev[pinVal]?.mode || "INPUT",
        val: value
      }
    }));
  };

  return (
    <div className="dashboard-container">
      {/* Header */}
      <header className="dashboard-header glass-panel">
        <div className="brand-section">
          <div className="brand-logo"><Cpu size={24} /></div>
          <h1 className="brand-title">ESP32 MCP Hardware Workspace</h1>
        </div>

        <div className="connection-controls">
          <div className="status-indicator">
            <span className={`status-dot ${connectionStatus}`} />
            <span style={{ textTransform: "capitalize" }}>{connectionStatus}</span>
          </div>

          {connectionStatus === "connected" ? (
            <button className="btn btn-danger" onClick={handleDisconnect}>
              Disconnect
            </button>
          ) : (
            <button className="btn btn-primary" onClick={handleConnectUSB} disabled={connectionStatus === "connecting"}>
              <Usb size={16} />
              Connect USB
            </button>
          )}

          <div style={{ width: 1, height: 20, backgroundColor: "var(--border-color)" }} />

          {isRunning ? (
            <button className="btn btn-danger" onClick={handleStopCode}>
              <Square size={16} /> Stop Program
            </button>
          ) : (
            <button className="btn btn-success" onClick={handleRunCode} disabled={!jsCode}>
              <Play size={16} /> Run Scratch
            </button>
          )}
        </div>
      </header>

      {/* Grid Dashboard */}
      <div className="dashboard-grid">
        {/* Left Column: Blockly Scratch Workspace */}
        <section className="workspace-panel">
          <div className="panel-header">
            <div className="panel-title"><Sliders size={16} /> Scratch Blockly Editor</div>
            <div style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>Drag & Drop Blocks</div>
          </div>
          <BlocklyWorkspace 
            onCodeChange={(js, cpp, py) => {
              setJsCode(js);
              setCppCode(cpp);
              setPyCode(py);
            }} 
            workspaceRef={workspaceRef}
          />
        </section>

        {/* Middle Column: ESP32 Board Simulator & Console */}
        <section className="center-panel">
          <nav className="tabs-nav">
            <button className={`tab-btn ${centerTab === "simulator" ? "active" : ""}`} onClick={() => setCenterTab("simulator")}>
              <Cpu size={14} /> ESP32 Simulator
            </button>
            <button className={`tab-btn ${centerTab === "terminal" ? "active" : ""}`} onClick={() => setCenterTab("terminal")}>
              <Terminal size={14} /> Console Logs
            </button>
          </nav>

          <div className="tab-content">
            {centerTab === "simulator" && (
              <div className="simulator-view">
                {/* SVG Visual Board */}
                <svg viewBox="0 0 300 450" className="esp32-svg">
                  {/* PCB Board */}
                  <rect x="20" y="10" width="260" height="430" rx="10" fill="#0f172a" stroke="#334155" strokeWidth="2" />
                  
                  {/* Copper ground fills / aesthetics */}
                  <rect x="30" y="20" width="240" height="410" rx="8" fill="none" stroke="rgba(234, 179, 8, 0.05)" strokeWidth="1" />
                  <path d="M 30,50 L 270,50 M 30,100 L 270,100 M 30,350 L 270,350" stroke="rgba(234, 179, 8, 0.04)" strokeWidth="1.5" />
                  
                  {/* ESP32 Chip Module */}
                  <rect x="75" y="30" width="150" height="150" rx="4" fill="#1e293b" stroke="#475569" strokeWidth="2" />
                  <rect x="80" y="35" width="140" height="35" fill="#0f172a" rx="2" />
                  <text x="150" y="55" fill="#94a3b8" fontSize="8" textAnchor="middle" fontFamily="monospace">ESP-WROOM-32</text>
                  
                  {/* Antenna trace details */}
                  <path d="M 85,45 L 85,38 L 95,38 L 95,45 L 105,45 L 105,38 L 115,38 L 115,45 L 125,45" fill="none" stroke="#64748b" strokeWidth="1" />
                  
                  {/* Onboard LED (Pin 2) */}
                  <circle cx="95" cy="140" r="6" 
                    fill={pinStates[2]?.val === 1 && pinStates[2]?.mode === "OUTPUT" ? "#3b82f6" : "#1e293b"} 
                    stroke="#475569" strokeWidth="1"
                    className={pinStates[2]?.val === 1 && pinStates[2]?.mode === "OUTPUT" ? "svg-led-glowing" : ""}
                  />
                  <text x="95" y="155" fill="#64748b" fontSize="6" textAnchor="middle">LED</text>
                  
                  {/* Power LED (Red) */}
                  <circle cx="205" cy="140" r="5" fill="#ef4444" stroke="#475569" strokeWidth="1" />
                  <text x="205" y="155" fill="#64748b" fontSize="6" textAnchor="middle">PWR</text>

                  {/* Left Side Header Pins */}
                  {Array.from({ length: 15 }).map((_, i) => {
                    const y = 80 + i * 22;
                    const leftPins = [33, 1, 36, 39, 34, 35, 32, 33, 25, 26, 27, 14, 12, 0, 13];
                    const pinNum = leftPins[i];
                    const state = pinStates[pinNum];
                    
                    let color = "#e2e8f0"; // disconnected
                    if (state?.mode === "OUTPUT") {
                      color = state.val === 1 ? "var(--accent-success)" : "#ef4444";
                    } else if (state?.mode === "INPUT" || state?.mode === "INPUT_PULLUP") {
                      color = "var(--accent-secondary)";
                    }
                    
                    return (
                      <g key={`left-${i}`}>
                        <rect x="22" y={y - 4} width="10" height="8" fill="#d97706" rx="1" />
                        <circle cx="27" cy={y} r="3" fill={color} className="svg-pin" />
                        <text x="38" y={y + 3} fill="#94a3b8" fontSize="8" fontFamily="monospace">
                          {pinNum === 33 && i === 0 ? "3V3" : pinNum === 1 && i === 1 ? "EN" : `G${pinNum}`}
                        </text>
                      </g>
                    );
                  })}

                  {/* Right Side Header Pins */}
                  {Array.from({ length: 15 }).map((_, i) => {
                    const y = 80 + i * 22;
                    const rightPins = [0, 23, 22, 1, 3, 21, 19, 18, 5, 17, 16, 4, 2, 15, 0];
                    const pinNum = rightPins[i];
                    const state = pinStates[pinNum];
                    
                    let color = "#e2e8f0";
                    if (state?.mode === "OUTPUT") {
                      color = state.val === 1 ? "var(--accent-success)" : "#ef4444";
                    } else if (state?.mode === "INPUT" || state?.mode === "INPUT_PULLUP") {
                      color = "var(--accent-secondary)";
                    }
                    
                    return (
                      <g key={`right-${i}`}>
                        <rect x="268" y={y - 4} width="10" height="8" fill="#d97706" rx="1" />
                        <circle cx="273" cy={y} r="3" fill={color} className="svg-pin" />
                        <text x="262" y={y + 3} fill="#94a3b8" fontSize="8" fontFamily="monospace" textAnchor="end">
                          {pinNum === 0 && i === 0 ? "GND" : pinNum === 0 && i === 14 ? "5V" : `G${pinNum}`}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                {/* Simulator Inputs Settings */}
                <div className="simulator-controls">
                  <div style={{ fontWeight: 600, fontSize: "0.8rem", marginBottom: 8, color: "#fff" }}>
                    Mock Sensors & Inputs
                  </div>
                  {/* Slider for Pin 34 (Analog Read Sensor) */}
                  <div className="control-row">
                    <span className="control-label">Pin 34 Analog (ADC)</span>
                    <input 
                      type="range" 
                      min="0" 
                      max="4095" 
                      value={pinStates[34]?.val || 0}
                      onChange={(e) => handleSimulatedValChange(34, parseInt(e.target.value))}
                      style={{ width: 120 }}
                    />
                    <span className="control-val">{pinStates[34]?.val || 0}</span>
                  </div>

                  {/* Switch for Pin 12 (Digital Switch) */}
                  <div className="control-row">
                    <span className="control-label">Pin 12 Digital (Button)</span>
                    <input 
                      type="checkbox" 
                      checked={pinStates[12]?.val === 1}
                      onChange={(e) => handleSimulatedValChange(12, e.target.checked ? 1 : 0)}
                    />
                    <span className="control-val">{pinStates[12]?.val === 1 ? "HIGH" : "LOW"}</span>
                  </div>
                </div>
              </div>
            )}

            {centerTab === "terminal" && (
              <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
                <div className="terminal-logs" style={{ height: "100%", backgroundColor: "#060913", borderRadius: 8 }}>
                  {logs.map((log) => (
                    <div key={log.id} className={`terminal-line ${log.type}`}>
                      {log.text}
                    </div>
                  ))}
                  {logs.length === 0 && (
                    <div style={{ color: "var(--text-muted)", fontStyle: "italic", textAlign: "center", marginTop: 40 }}>
                      No activity logs yet. Connect hardware or run code to see console traffic.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Micro Terminal Footer (Only shown when simulator tab is open) */}
          {centerTab === "simulator" && (
            <div className="terminal-container">
              <div className="terminal-header">
                <span className="panel-title" style={{ fontSize: "0.75rem" }}><Terminal size={12} /> Serial Traffic</span>
                <button className="btn btn-secondary" style={{ padding: "2px 6px", fontSize: "0.7rem" }} onClick={() => setLogs([])}>
                  Clear
                </button>
              </div>
              <div className="terminal-logs">
                {logs.slice(-10).map((log) => (
                  <div key={log.id} className={`terminal-line ${log.type}`}>
                    {log.text}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Code Generators & AI Chat Playground */}
        <section className="right-panel">
          <nav className="tabs-nav">
            <button className={`tab-btn ${rightTab === "code" ? "active" : ""}`} onClick={() => setRightTab("code")}>
              <Code size={14} /> Generated Code
            </button>
            <button className={`tab-btn ${rightTab === "mcp" ? "active" : ""}`} onClick={() => setRightTab("mcp")}>
              <MessageSquare size={14} /> AI MCP Chat
            </button>
          </nav>

          <div className="tab-content">
            {rightTab === "code" && (
              <div className="code-viewer-container">
                {/* Arduino C++ */}
                <div className="code-block-wrapper">
                  <div className="code-header">
                    <span>Arduino Sketch (C++)</span>
                    <button className="btn btn-secondary" style={{ padding: "4px 8px", fontSize: "0.7rem" }} onClick={() => handleCopy(cppCode, "cpp")}>
                      {copiedType === "cpp" ? <Check size={12} /> : <Copy size={12} />}
                      Copy
                    </button>
                  </div>
                  <pre className="code-content">
                    <code>{cppCode || "// Drag blocks into workspace to see C++"}</code>
                  </pre>
                </div>

                {/* MicroPython */}
                <div className="code-block-wrapper">
                  <div className="code-header">
                    <span>MicroPython</span>
                    <button className="btn btn-secondary" style={{ padding: "4px 8px", fontSize: "0.7rem" }} onClick={() => handleCopy(pyCode, "py")}>
                      {copiedType === "py" ? <Check size={12} /> : <Copy size={12} />}
                      Copy
                    </button>
                  </div>
                  <pre className="code-content">
                    <code>{pyCode || "# Drag blocks into workspace to see Python"}</code>
                  </pre>
                </div>
              </div>
            )}

            {rightTab === "mcp" && (
              <div className="ai-chat-container">
                <div className="chat-history">
                  {chatMessages.map((msg, i) => (
                    <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
                      <div className={`chat-bubble ${msg.sender}`}>
                        {msg.text}
                      </div>
                      {msg.mcpCalls && msg.mcpCalls.length > 0 && (
                        <div style={{ maxWidth: "85%", alignSelf: "flex-start", width: "100%" }}>
                          {msg.mcpCalls.map((call, idx) => (
                            <div key={idx} className="mcp-log">
                              🛠️ MCP: callTool('{call.tool}', {JSON.stringify(call.args)})
                              <div style={{ opacity: 0.7, color: "var(--accent-success)" }}>
                                └─ Response: {call.response || "waiting..."}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {isAiThinking && (
                    <div className="chat-bubble assistant" style={{ fontStyle: "italic", opacity: 0.7 }}>
                      🤖 Thinking & running hardware tools...
                    </div>
                  )}
                </div>

                {/* Quick Prompts */}
                <div style={{ padding: 8, display: "flex", flexWrap: "wrap", gap: 6, borderTop: "1px solid var(--border-color)" }}>
                  <button className="btn btn-secondary" style={{ padding: "4px 8px", fontSize: "0.75rem" }} onClick={() => handleAiCommand("Blink the blue LED")}>
                    ⚡ Blink Blue LED
                  </button>
                  <button className="btn btn-secondary" style={{ padding: "4px 8px", fontSize: "0.75rem" }} onClick={() => handleAiCommand("Turn on Pin 12 LED")}>
                    💡 Turn on GPIO 12
                  </button>
                  <button className="btn btn-secondary" style={{ padding: "4px 8px", fontSize: "0.75rem" }} onClick={() => handleAiCommand("Read ADC Pin 34")}>
                    🌡️ Read Analog Pin 34
                  </button>
                </div>

                <div className="chat-input-area">
                  <input 
                    type="text" 
                    className="chat-input" 
                    placeholder="Ask AI to toggle pins, read sensors..." 
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAiCommand(chatInput)}
                  />
                  <button className="btn btn-primary" onClick={() => handleAiCommand(chatInput)}>
                    Send
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* MCP Configuration Info Modal */}
      <footer style={{ 
        height: 32, 
        borderTop: "1px solid var(--border-color)", 
        backgroundColor: "var(--bg-secondary)", 
        fontSize: "0.72rem", 
        color: "var(--text-secondary)", 
        display: "flex", 
        alignItems: "center", 
        justifyContent: "space-between",
        padding: "0 24px"
      }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <Sparkles size={12} color="var(--accent-secondary)" />
          <span>MCP Server Directory: <code>~/.gemini/antigravity/scratch/mcp-server</code></span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <a href="#how-to-use" onClick={() => {
            alert(`How to connect Claude Desktop to your local ESP32:
1. Open Claude Desktop Configuration (config.json)
2. Add the following to "mcpServers":
   "esp32-controller": {
     "command": "node",
     "args": ["/home/mohi/.gemini/antigravity/scratch/mcp-server/index.js"]
   }
3. Restart Claude. The AI will now have tools like "list_ports", "connect", "pin_mode", and "digital_write" to control your physical ESP32 directly!`);
          }} style={{ color: "var(--accent-secondary)", textDecoration: "none", display: "flex", alignItems: "center", gap: 4 }}>
            <Info size={12} />
            How to use MCP with Claude
          </a>
        </div>
      </footer>
    </div>
  );
}
