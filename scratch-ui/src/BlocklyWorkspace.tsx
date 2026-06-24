import { useEffect, useRef } from "react";
import * as Blockly from "blockly";
import { javascriptGenerator } from "blockly/javascript";

export const ESP32_PINS = [
  { val: 2, label: "GPIO 2 (LED)", type: "digital/PWM" },
  { val: 4, label: "GPIO 4", type: "digital/PWM/ADC" },
  { val: 5, label: "GPIO 5", type: "digital/PWM" },
  { val: 12, label: "GPIO 12", type: "digital/PWM/ADC" },
  { val: 13, label: "GPIO 13", type: "digital/PWM/ADC" },
  { val: 14, label: "GPIO 14", type: "digital/PWM/ADC" },
  { val: 15, label: "GPIO 15", type: "digital/PWM/ADC" },
  { val: 16, label: "GPIO 16 (RX2)", type: "digital/PWM" },
  { val: 17, label: "GPIO 17 (TX2)", type: "digital/PWM" },
  { val: 18, label: "GPIO 18", type: "digital" },
  { val: 19, label: "GPIO 19", type: "digital" },
  { val: 21, label: "GPIO 21 (SDA)", type: "I2C" },
  { val: 22, label: "GPIO 22 (SCL)", type: "I2C" },
  { val: 23, label: "GPIO 23", type: "digital" },
  { val: 25, label: "GPIO 25 (DAC)", type: "digital/DAC" },
  { val: 26, label: "GPIO 26 (DAC)", type: "digital/DAC" },
  { val: 27, label: "GPIO 27", type: "digital/PWM/ADC" },
  { val: 32, label: "GPIO 32", type: "digital/PWM/ADC" },
  { val: 33, label: "GPIO 33", type: "digital/PWM/ADC" },
  { val: 34, label: "GPIO 34 (Input)", type: "ADC" },
  { val: 35, label: "GPIO 35 (Input)", type: "ADC" },
  { val: 36, label: "GPIO 36 (Input)", type: "ADC" },
  { val: 39, label: "GPIO 39 (Input)", type: "ADC" }
];

const PIN_DROPDOWN = ESP32_PINS.map(p => [p.label, String(p.val)]);

// Initialize custom C++ and MicroPython generators
const cppGenerator = new Blockly.Generator("ArduinoCPP");
cppGenerator.init = function(workspace: any) {
  this.definitions_ = Object.create(null);
};
cppGenerator.finish = function(code: string) {
  return code;
};
cppGenerator.scrub_ = function(block: any, code: string, thisOnly: boolean) {
  const nextBlock = block.nextConnection && block.nextConnection.targetBlock();
  const nextCode = thisOnly ? "" : cppGenerator.blockToCode(nextBlock);
  return code + nextCode;
};

const pythonGenerator = new Blockly.Generator("ESP32Python");
pythonGenerator.init = function(workspace: any) {
  this.definitions_ = Object.create(null);
};
pythonGenerator.finish = function(code: string) {
  // Collect imports
  const imports = [];
  for (const name in this.definitions_) {
    imports.push(this.definitions_[name]);
  }
  const importsCode = imports.length > 0 ? imports.join("\n") + "\n\n" : "";
  return importsCode + code;
};
pythonGenerator.scrub_ = function(block: any, code: string, thisOnly: boolean) {
  const nextBlock = block.nextConnection && block.nextConnection.targetBlock();
  const nextCode = thisOnly ? "" : pythonGenerator.blockToCode(nextBlock);
  return code + nextCode;
};

// --- Custom Blocks Setup ---
try {
  Blockly.common.defineBlocksWithJsonArray([
    {
      type: "esp32_on_start",
      message0: "On Start %1 %2",
      args0: [
        { type: "input_dummy" },
        { type: "input_statement", name: "DO" }
      ],
      colour: "#6366f1",
      tooltip: "Code runs once when the ESP32 starts.",
      helpUrl: ""
    },
    {
      type: "esp32_forever",
      message0: "Repeat Forever %1 %2",
      args0: [
        { type: "input_dummy" },
        { type: "input_statement", name: "DO" }
      ],
      colour: "#10b981",
      previousStatement: null,
      nextStatement: null,
      tooltip: "Loops the code inside forever.",
      helpUrl: ""
    },
    {
      type: "esp32_pin_mode",
      message0: "Set Pin %1 to Mode %2",
      args0: [
        {
          type: "field_dropdown",
          name: "PIN",
          options: PIN_DROPDOWN
        },
        {
          type: "field_dropdown",
          name: "MODE",
          options: [["OUTPUT", "OUTPUT"], ["INPUT", "INPUT"], ["INPUT_PULLUP", "INPUT_PULLUP"]]
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#4f46e5",
      tooltip: "Configure GPIO pin mode.",
      helpUrl: ""
    },
    {
      type: "esp32_digital_write",
      message0: "Digital Write Pin %1 to %2",
      args0: [
        {
          type: "field_dropdown",
          name: "PIN",
          options: PIN_DROPDOWN
        },
        {
          type: "field_dropdown",
          name: "VALUE",
          options: [["HIGH", "1"], ["LOW", "0"]]
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#4f46e5",
      tooltip: "Write HIGH or LOW to a pin.",
      helpUrl: ""
    },
    {
      type: "esp32_digital_read",
      message0: "Digital Read Pin %1",
      args0: [
        {
          type: "field_dropdown",
          name: "PIN",
          options: PIN_DROPDOWN
        }
      ],
      output: "Number",
      colour: "#4f46e5",
      tooltip: "Read digital state from a pin (0 or 1).",
      helpUrl: ""
    },
    {
      type: "esp32_analog_write",
      message0: "Set Pin %1 PWM Value %2",
      args0: [
        {
          type: "field_dropdown",
          name: "PIN",
          options: PIN_DROPDOWN
        },
        {
          type: "input_value",
          name: "VALUE",
          check: "Number"
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#4f46e5",
      tooltip: "Set a PWM duty cycle (0-255) on a pin.",
      helpUrl: ""
    },
    {
      type: "esp32_analog_read",
      message0: "Analog Read Pin %1",
      args0: [
        {
          type: "field_dropdown",
          name: "PIN",
          options: PIN_DROPDOWN
        }
      ],
      output: "Number",
      colour: "#4f46e5",
      tooltip: "Read analog value from an ADC pin (0-4095).",
      helpUrl: ""
    },
    {
      type: "esp32_delay",
      message0: "Delay %1 ms",
      args0: [
        {
          type: "input_value",
          name: "MS",
          check: "Number"
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#a855f7",
      tooltip: "Wait for a specified duration in milliseconds.",
      helpUrl: ""
    },
    {
      type: "esp32_print",
      message0: "Print to Terminal %1",
      args0: [
        {
          type: "input_value",
          name: "TEXT"
        }
      ],
      previousStatement: null,
      nextStatement: null,
      colour: "#ec4899",
      tooltip: "Print text or numbers to the terminal.",
      helpUrl: ""
    }
  ]);
} catch (e) {
  // Catch any re-definition errors during hot reload
  console.warn(e);
}

// --- JS Generators ---
javascriptGenerator.forBlock["esp32_on_start"] = function(block: any, generator: any) {
  const branch = generator.statementToCode(block, "DO");
  return `async function runStart() {\n${branch}}\nawait runStart();\n`;
};

javascriptGenerator.forBlock["esp32_forever"] = function(block: any, generator: any) {
  const branch = generator.statementToCode(block, "DO");
  return `while (esp32.isRunning()) {\n${branch}  await esp32.delay(20); // Prevent locks\n}\n`;
};

javascriptGenerator.forBlock["esp32_pin_mode"] = function(block: any, generator: any) {
  const pin = block.getFieldValue("PIN");
  const mode = block.getFieldValue("MODE");
  return `await esp32.pinMode(${pin}, "${mode}");\n`;
};

javascriptGenerator.forBlock["esp32_digital_write"] = function(block: any, generator: any) {
  const pin = block.getFieldValue("PIN");
  const value = block.getFieldValue("VALUE");
  return `await esp32.digitalWrite(${pin}, ${value});\n`;
};

javascriptGenerator.forBlock["esp32_digital_read"] = function(block: any, generator: any) {
  const pin = block.getFieldValue("PIN");
  return [`await esp32.digitalRead(${pin})`, javascriptGenerator.ORDER_AWAIT];
};

javascriptGenerator.forBlock["esp32_analog_write"] = function(block: any, generator: any) {
  const pin = block.getFieldValue("PIN");
  const value = generator.valueToCode(block, "VALUE", javascriptGenerator.ORDER_ASSIGNMENT) || "0";
  return `await esp32.analogWrite(${pin}, ${value});\n`;
};

javascriptGenerator.forBlock["esp32_analog_read"] = function(block: any, generator: any) {
  const pin = block.getFieldValue("PIN");
  return [`await esp32.analogRead(${pin})`, javascriptGenerator.ORDER_AWAIT];
};

javascriptGenerator.forBlock["esp32_delay"] = function(block: any, generator: any) {
  const ms = generator.valueToCode(block, "MS", javascriptGenerator.ORDER_NONE) || "100";
  return `await esp32.delay(${ms});\n`;
};

javascriptGenerator.forBlock["esp32_print"] = function(block: any, generator: any) {
  const val = generator.valueToCode(block, "TEXT", javascriptGenerator.ORDER_NONE) || '""';
  return `await esp32.print(${val});\n`;
};

// --- C++ Generators ---
cppGenerator.forBlock["esp32_on_start"] = function(block: any) {
  const branch = cppGenerator.statementToCode(block, "DO");
  return `void setup() {\n  Serial.begin(115200);\n${branch}}\n\n`;
};

cppGenerator.forBlock["esp32_forever"] = function(block: any) {
  const branch = cppGenerator.statementToCode(block, "DO");
  return `void loop() {\n${branch}}\n\n`;
};

cppGenerator.forBlock["esp32_pin_mode"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  const mode = block.getFieldValue("MODE");
  return `  pinMode(${pin}, ${mode});\n`;
};

cppGenerator.forBlock["esp32_digital_write"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  const val = block.getFieldValue("VALUE") === "1" ? "HIGH" : "LOW";
  return `  digitalWrite(${pin}, ${val});\n`;
};

cppGenerator.forBlock["esp32_digital_read"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  return [`digitalRead(${pin})`, 0];
};

cppGenerator.forBlock["esp32_analog_write"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  const val = cppGenerator.valueToCode(block, "VALUE", 0) || "0";
  return `  analogWrite(${pin}, ${val});\n`;
};

cppGenerator.forBlock["esp32_analog_read"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  return [`analogRead(${pin})`, 0];
};

cppGenerator.forBlock["esp32_delay"] = function(block: any) {
  const ms = cppGenerator.valueToCode(block, "MS", 0) || "100";
  return `  delay(${ms});\n`;
};

cppGenerator.forBlock["esp32_print"] = function(block: any) {
  const text = cppGenerator.valueToCode(block, "TEXT", 0) || '""';
  return `  Serial.println(${text});\n`;
};

// C++ Standard block helpers
cppGenerator.forBlock["math_number"] = function(block: any) {
  return [String(block.getFieldValue("NUM")), 0];
};
cppGenerator.forBlock["text"] = function(block: any) {
  return [JSON.stringify(block.getFieldValue("TEXT")), 0];
};
cppGenerator.forBlock["logic_compare"] = function(block: any) {
  const op = block.getFieldValue("OP");
  const ops: Record<string, string> = { EQ: "==", NEQ: "!=", LT: "<", LTE: "<=", GT: ">", GTE: ">=" };
  const a = cppGenerator.valueToCode(block, "A", 0) || "0";
  const b = cppGenerator.valueToCode(block, "B", 0) || "0";
  return [`(${a} ${ops[op]} ${b})`, 0];
};
cppGenerator.forBlock["controls_if"] = function(block: any) {
  let n = 0;
  let code = "";
  do {
    const cond = cppGenerator.valueToCode(block, "IF" + n, 0) || "false";
    const branch = cppGenerator.statementToCode(block, "DO" + n);
    code += `${n > 0 ? "else " : ""}if (${cond}) {\n${branch}}\n`;
    n++;
  } while (block.getInput("IF" + n));
  if (block.getInput("ELSE")) {
    const branch = cppGenerator.statementToCode(block, "ELSE");
    code += `else {\n${branch}}\n`;
  }
  return code;
};

// --- MicroPython Generators ---
pythonGenerator.forBlock["esp32_on_start"] = function(block: any) {
  const branch = pythonGenerator.statementToCode(block, "DO");
  return `# Setup Code\ndef setup():\n${branch || "  pass\n"}\n`;
};

pythonGenerator.forBlock["esp32_forever"] = function(block: any) {
  const branch = pythonGenerator.statementToCode(block, "DO");
  const formattedBranch = branch ? branch : "  pass\n";
  return `# Loop Code\ndef loop():\n  while True:\n  ${formattedBranch.replace(/\n/g, "\n  ")}\n`;
};

pythonGenerator.forBlock["esp32_pin_mode"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  const mode = block.getFieldValue("MODE");
  const pyMode = mode === "OUTPUT" ? "Pin.OUT" : "Pin.IN";
  pythonGenerator.definitions_["import_pin"] = "from machine import Pin";
  return `  pin_${pin} = Pin(${pin}, ${pyMode})\n`;
};

pythonGenerator.forBlock["esp32_digital_write"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  const val = block.getFieldValue("VALUE");
  pythonGenerator.definitions_["import_pin"] = "from machine import Pin";
  return `  try:\n    pin_${pin}.value(${val})\n  except NameError:\n    pin_${pin} = Pin(${pin}, Pin.OUT)\n    pin_${pin}.value(${val})\n`;
};

pythonGenerator.forBlock["esp32_digital_read"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  pythonGenerator.definitions_["import_pin"] = "from machine import Pin";
  return [`pin_${pin}.value()`, 0];
};

pythonGenerator.forBlock["esp32_analog_write"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  const val = pythonGenerator.valueToCode(block, "VALUE", 0) || "0";
  pythonGenerator.definitions_["import_pwm"] = "from machine import Pin, PWM";
  return `  try:\n    pwm_${pin}.duty(${val})\n  except NameError:\n    pwm_${pin} = PWM(Pin(${pin}), freq=1000)\n    pwm_${pin}.duty(${val})\n`;
};

pythonGenerator.forBlock["esp32_analog_read"] = function(block: any) {
  const pin = block.getFieldValue("PIN");
  pythonGenerator.definitions_["import_adc"] = "from machine import Pin, ADC";
  return [`ADC(Pin(${pin})).read()`, 0];
};

pythonGenerator.forBlock["esp32_delay"] = function(block: any) {
  const ms = pythonGenerator.valueToCode(block, "MS", 0) || "100";
  pythonGenerator.definitions_["import_time"] = "import time";
  return `  time.sleep_ms(${ms})\n`;
};

pythonGenerator.forBlock["esp32_print"] = function(block: any) {
  const text = pythonGenerator.valueToCode(block, "TEXT", 0) || '""';
  return `  print(${text})\n`;
};

// Python Standard block helpers
pythonGenerator.forBlock["math_number"] = function(block: any) {
  return [String(block.getFieldValue("NUM")), 0];
};
pythonGenerator.forBlock["text"] = function(block: any) {
  return [JSON.stringify(block.getFieldValue("TEXT")), 0];
};
pythonGenerator.forBlock["logic_compare"] = function(block: any) {
  const op = block.getFieldValue("OP");
  const ops: Record<string, string> = { EQ: "==", NEQ: "!=", LT: "<", LTE: "<=", GT: ">", GTE: ">=" };
  const a = pythonGenerator.valueToCode(block, "A", 0) || "0";
  const b = pythonGenerator.valueToCode(block, "B", 0) || "0";
  return [`(${a} ${ops[op]} ${b})`, 0];
};
pythonGenerator.forBlock["controls_if"] = function(block: any) {
  let n = 0;
  let code = "";
  do {
    const cond = pythonGenerator.valueToCode(block, "IF" + n, 0) || "False";
    const branch = pythonGenerator.statementToCode(block, "DO" + n);
    const formattedBranch = branch ? branch : "    pass\n";
    code += `${n > 0 ? "el" : ""}if ${cond}:\n${formattedBranch}`;
    n++;
  } while (block.getInput("IF" + n));
  if (block.getInput("ELSE")) {
    const branch = pythonGenerator.statementToCode(block, "ELSE");
    const formattedBranch = branch ? branch : "    pass\n";
    code += `else:\n${formattedBranch}`;
  }
  return code;
};

// Define dark Blockly theme
const darkTheme = Blockly.Theme.defineTheme("darkTheme", {
  base: Blockly.Themes.Classic,
  componentStyles: {
    workspaceBackgroundColour: "#0b0f19",
    toolboxBackgroundColour: "#131a2e",
    toolboxTextColour: "#94a3b8",
    flyoutBackgroundColour: "#131a2e",
    flyoutTextColour: "#94a3b8",
    scrollbarColour: "#1e2942",
    scrollbarOpacity: 0.7,
    insertionMarkerColour: "#6366f1",
    insertionMarkerOpacity: 0.3
  }
});

const toolboxConfig = {
  kind: "categoryToolbox",
  contents: [
    {
      kind: "category",
      name: "ESP32 Pins",
      colour: "#4f46e5",
      contents: [
        { kind: "block", type: "esp32_pin_mode" },
        { kind: "block", type: "esp32_digital_write" },
        { kind: "block", type: "esp32_digital_read" },
        {
          kind: "block",
          type: "esp32_analog_write",
          inputs: {
            VALUE: {
              shadow: {
                type: "math_number",
                fields: { NUM: 128 }
              }
            }
          }
        },
        { kind: "block", type: "esp32_analog_read" }
      ]
    },
    {
      kind: "category",
      name: "Control",
      colour: "#10b981",
      contents: [
        { kind: "block", type: "esp32_on_start" },
        { kind: "block", type: "esp32_forever" },
        {
          kind: "block",
          type: "esp32_delay",
          inputs: {
            MS: {
              shadow: {
                type: "math_number",
                fields: { NUM: 1000 }
              }
            }
          }
        },
        { kind: "block", type: "controls_if" }
      ]
    },
    {
      kind: "category",
      name: "Logic",
      colour: "#06b6d4",
      contents: [
        { kind: "block", type: "logic_compare" }
      ]
    },
    {
      kind: "category",
      name: "Math",
      colour: "#f59e0b",
      contents: [
        { kind: "block", type: "math_number" }
      ]
    },
    {
      kind: "category",
      name: "Output",
      colour: "#ec4899",
      contents: [
        {
          kind: "block",
          type: "esp32_print",
          inputs: {
            TEXT: {
              shadow: {
                type: "text",
                fields: { TEXT: "ESP32 running!" }
              }
            }
          }
        },
        { kind: "block", type: "text" }
      ]
    }
  ]
};

interface BlocklyWorkspaceProps {
  onCodeChange: (js: string, cpp: string, py: string) => void;
  workspaceRef: React.MutableRefObject<any>;
}

export default function BlocklyWorkspace({ onCodeChange, workspaceRef }: BlocklyWorkspaceProps) {
  const blocklyDivRef = useRef<HTMLDivElement>(null);
  const onCodeChangeRef = useRef(onCodeChange);

  useEffect(() => {
    onCodeChangeRef.current = onCodeChange;
  }, [onCodeChange]);

  useEffect(() => {
    if (!blocklyDivRef.current) return;

    const workspace = Blockly.inject(blocklyDivRef.current, {
      toolbox: toolboxConfig,
      theme: darkTheme,
      grid: {
        spacing: 20,
        length: 3,
        colour: "#1e2942",
        snap: true
      },
      zoom: {
        controls: true,
        wheel: true,
        startScale: 0.9,
        maxScale: 2,
        minScale: 0.5,
        scaleSpeed: 1.2
      },
      trashcan: true
    });

    workspaceRef.current = workspace;

    // Load initial layout: On Start + Repeat Forever
    const startBlock = workspace.newBlock("esp32_on_start");
    startBlock.initSvg();
    startBlock.render();
    startBlock.moveTo(new Blockly.utils.Coordinate(50, 50));

    const foreverBlock = workspace.newBlock("esp32_forever");
    foreverBlock.initSvg();
    foreverBlock.render();
    foreverBlock.moveTo(new Blockly.utils.Coordinate(50, 200));

    function updateCode() {
      try {
        const jsCode = javascriptGenerator.workspaceToCode(workspace);
        const cppCode = cppGenerator.workspaceToCode(workspace);
        const pyCode = pythonGenerator.workspaceToCode(workspace);
        if (onCodeChangeRef.current) {
          onCodeChangeRef.current(jsCode, cppCode, pyCode);
        }
      } catch (e) {
        console.error("Generator error", e);
      }
    }

    workspace.addChangeListener(updateCode);
    updateCode(); // Initial call

    // Resize handler
    const resizeObserver = new ResizeObserver(() => {
      Blockly.svgResize(workspace);
    });
    resizeObserver.observe(blocklyDivRef.current);

    return () => {
      resizeObserver.disconnect();
      workspace.dispose();
    };
  }, [workspaceRef]);

  return <div ref={blocklyDivRef} className="blockly-container" />;
}
