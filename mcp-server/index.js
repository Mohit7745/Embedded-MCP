#!/usr/bin/env node

/**
 * ESP32 MCP Server
 * 
 * Model Context Protocol (MCP) server that exposes ESP32 microcontroller pins, 
 * ADC, PWM, and I2C buses as tools to AI agents.
 */

import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { SerialPort } from "serialport";

// Active serial connection
let port = null;
let buffer = "";
const lineListeners = new Set();

// Command queue to serialize serial operations
const queue = [];
let queueRunning = false;

// Initialize MCP Server
const server = new Server(
  {
    name: "esp32-controller",
    version: "1.0.0",
  },
  {
    capabilities: {
      tools: {},
    },
  }
);

// Helper to scan serial ports
async function listSerialPorts() {
  try {
    const ports = await SerialPort.list();
    return ports.map(p => ({
      path: p.path,
      manufacturer: p.manufacturer || "Unknown",
      pnpId: p.pnpId || "Unknown",
      vendorId: p.vendorId || "Unknown",
      productId: p.productId || "Unknown",
    }));
  } catch (err) {
    throw new Error(`Failed to list serial ports: ${err.message}`);
  }
}

// Handle lines from Serial
function handleLine(line) {
  for (const listener of lineListeners) {
    listener(line);
  }
}

// Queue worker to run commands one-by-one
async function processQueue() {
  if (queueRunning || queue.length === 0) return;
  queueRunning = true;
  
  while (queue.length > 0) {
    const { cmd, resolve, reject } = queue.shift();
    try {
      const result = await executeCommandDirectly(cmd);
      resolve(result);
    } catch (err) {
      reject(err);
    }
  }
  
  queueRunning = false;
}

// Write to serial and wait for the specific response matching the command
function executeCommandDirectly(cmd) {
  return new Promise((resolve, reject) => {
    if (!port || !port.isOpen) {
      return reject(new Error("Serial port is not connected. Call 'connect' tool first."));
    }
    
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Serial command timeout: '${cmd}'`));
    }, 5000);
    
    function onData(line) {
      const cmdParts = cmd.split(" ");
      const cmdWord = cmdParts[0].toUpperCase();
      
      // Match responses starting with OK <CMD>, VALUE <CMD>, ERROR <CMD> or PONG for PING
      if (line.startsWith(`OK ${cmdWord}`) || 
          line.startsWith(`VALUE ${cmdWord}`) || 
          line.startsWith(`ERROR ${cmdWord}`) || 
          (cmdWord === "PING" && line === "PONG") ||
          line.startsWith("ERROR")) {
        cleanup();
        resolve(line);
      }
    }
    
    function onError(err) {
      cleanup();
      reject(err);
    }
    
    function cleanup() {
      clearTimeout(timeout);
      lineListeners.delete(onData);
      if (port) {
        port.removeListener("error", onError);
      }
    }
    
    lineListeners.add(onData);
    port.on("error", onError);
    
    port.write(cmd + "\n", (err) => {
      if (err) {
        cleanup();
        reject(new Error(`Failed to write to serial port: ${err.message}`));
      }
    });
  });
}

// Queue command
function queueCommand(cmd) {
  return new Promise((resolve, reject) => {
    queue.push({ cmd, resolve, reject });
    processQueue();
  });
}

// Define available tools
server.setRequestHandler(ListToolsRequestSchema, async () => {
  return {
    tools: [
      {
        name: "list_ports",
        description: "List available serial ports on the host system.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "connect",
        description: "Connect to the ESP32 via a serial port.",
        inputSchema: {
          type: "object",
          properties: {
            path: { type: "string", description: "Serial port path, e.g., /dev/ttyUSB0 or COM3" },
            baudRate: { type: "number", description: "Baud rate, default 115200", default: 115200 },
          },
          required: ["path"],
        },
      },
      {
        name: "disconnect",
        description: "Close the serial connection to the ESP32.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "ping",
        description: "Ping the connected ESP32 to verify communication.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "pin_mode",
        description: "Set the mode of a GPIO pin (INPUT, OUTPUT, or INPUT_PULLUP).",
        inputSchema: {
          type: "object",
          properties: {
            pin: { type: "number", description: "GPIO pin number (e.g., 2, 4, 12, etc.)" },
            mode: { type: "string", enum: ["INPUT", "OUTPUT", "INPUT_PULLUP"], description: "Pin mode" },
          },
          required: ["pin", "mode"],
        },
      },
      {
        name: "digital_write",
        description: "Write a high (1) or low (0) digital value to an output GPIO pin.",
        inputSchema: {
          type: "object",
          properties: {
            pin: { type: "number", description: "GPIO pin number" },
            value: { type: "number", enum: [0, 1], description: "Value to write (0 = LOW, 1 = HIGH)" },
          },
          required: ["pin", "value"],
        },
      },
      {
        name: "digital_read",
        description: "Read a digital value from a GPIO pin.",
        inputSchema: {
          type: "object",
          properties: {
            pin: { type: "number", description: "GPIO pin number" },
          },
          required: ["pin"],
        },
      },
      {
        name: "analog_write",
        description: "Write a PWM/analog value to a pin (0 to 255). Used for LED brightness, motors, etc.",
        inputSchema: {
          type: "object",
          properties: {
            pin: { type: "number", description: "GPIO pin number supporting PWM output" },
            value: { type: "number", minimum: 0, maximum: 255, description: "Duty cycle (0 - 255)" },
          },
          required: ["pin", "value"],
        },
      },
      {
        name: "analog_read",
        description: "Read an analog/ADC value from a pin (0 to 4095).",
        inputSchema: {
          type: "object",
          properties: {
            pin: { type: "number", description: "GPIO pin supporting ADC input (e.g., 32-39, 34-36)" },
          },
          required: ["pin"],
        },
      },
      {
        name: "i2c_scan",
        description: "Scan the I2C bus for connected devices and return their decimal addresses.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "i2c_write",
        description: "Write data to an I2C device.",
        inputSchema: {
          type: "object",
          properties: {
            address: { type: "number", description: "Decimal address of the I2C device" },
            register: { type: "number", description: "Register address to write to" },
            values: {
              type: "array",
              items: { type: "number" },
              description: "Array of byte values to write",
            },
          },
          required: ["address", "register", "values"],
        },
      },
      {
        name: "i2c_read",
        description: "Read data from an I2C device.",
        inputSchema: {
          type: "object",
          properties: {
            address: { type: "number", description: "Decimal address of the I2C device" },
            register: { type: "number", description: "Register address to read from" },
            length: { type: "number", description: "Number of bytes to read" },
          },
          required: ["address", "register", "length"],
        },
      },
    ],
  };
});

// Implement tool execution
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args } = request.params;

  try {
    switch (name) {
      case "list_ports": {
        const portsList = await listSerialPorts();
        return {
          content: [{ type: "text", text: JSON.stringify(portsList, null, 2) }],
        };
      }
      
      case "connect": {
        const { path, baudRate = 115200 } = args;
        
        if (port && port.isOpen) {
          throw new Error("A serial port is already open. Disconnect first.");
        }
        
        return new Promise((resolve, reject) => {
          port = new SerialPort({ path, baudRate, autoOpen: false });
          
          port.open((err) => {
            if (err) {
              return reject({
                content: [{ type: "text", text: `Error opening port: ${err.message}` }],
                isError: true,
              });
            }
            
            // Set up data processing
            buffer = "";
            port.on("data", (data) => {
              buffer += data.toString();
              let boundary = buffer.indexOf("\n");
              while (boundary !== -1) {
                const line = buffer.substring(0, boundary).trim();
                buffer = buffer.substring(boundary + 1);
                if (line) {
                  handleLine(line);
                }
                boundary = buffer.indexOf("\n");
              }
            });
            
            resolve({
              content: [{ type: "text", text: `Successfully connected to ESP32 on port ${path}` }],
            });
          });
        });
      }
      
      case "disconnect": {
        if (!port || !port.isOpen) {
          return {
            content: [{ type: "text", text: "No serial port is currently open." }],
          };
        }
        
        return new Promise((resolve) => {
          port.close((err) => {
            port = null;
            if (err) {
              resolve({
                content: [{ type: "text", text: `Error closing port: ${err.message}` }],
                isError: true,
              });
            } else {
              resolve({
                content: [{ type: "text", text: "Successfully disconnected." }],
              });
            }
          });
        });
      }
      
      case "ping": {
        const res = await queueCommand("PING");
        return { content: [{ type: "text", text: res }] };
      }
      
      case "pin_mode": {
        const { pin, mode } = args;
        let modeNum = 0; // INPUT
        if (mode === "OUTPUT") modeNum = 1;
        if (mode === "INPUT_PULLUP") modeNum = 2;
        
        const res = await queueCommand(`MODE ${pin} ${modeNum}`);
        return { content: [{ type: "text", text: res }] };
      }
      
      case "digital_write": {
        const { pin, value } = args;
        const res = await queueCommand(`DWRITE ${pin} ${value}`);
        return { content: [{ type: "text", text: res }] };
      }
      
      case "digital_read": {
        const { pin } = args;
        const res = await queueCommand(`DREAD ${pin}`);
        return { content: [{ type: "text", text: res }] };
      }
      
      case "analog_write": {
        const { pin, value } = args;
        const res = await queueCommand(`AWRITE ${pin} ${value}`);
        return { content: [{ type: "text", text: res }] };
      }
      
      case "analog_read": {
        const { pin } = args;
        const res = await queueCommand(`AREAD ${pin}`);
        return { content: [{ type: "text", text: res }] };
      }
      
      case "i2c_scan": {
        const res = await queueCommand("I2CSCAN");
        return { content: [{ type: "text", text: res }] };
      }
      
      case "i2c_write": {
        const { address, register, values } = args;
        const valStr = values.join(" ");
        const res = await queueCommand(`I2CWRITE ${address} ${register} ${valStr}`);
        return { content: [{ type: "text", text: res }] };
      }
      
      case "i2c_read": {
        const { address, register, length } = args;
        const res = await queueCommand(`I2CREAD ${address} ${register} ${length}`);
        return { content: [{ type: "text", text: res }] };
      }

      default:
        throw new Error(`Unknown tool: ${name}`);
    }
  } catch (err) {
    return {
      content: [{ type: "text", text: `Error: ${err.message}` }],
      isError: true,
    };
  }
});

// Run server using stdio transport
async function run() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("ESP32 MCP Server running on stdio");
}

run().catch((err) => {
  console.error("Fatal error starting server:", err);
  process.exit(1);
});
