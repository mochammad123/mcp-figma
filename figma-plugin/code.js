figma.showUI(__html__, { width: 360, height: 180 });

figma.ui.onmessage = async (message) => {
  if (message.type === "plugin-ready-request") {
    postReady();
    return;
  }

  if (message.type !== "command") {
    return;
  }

  try {
    const result = await executeCommand(message.command, message.args || {});
    figma.ui.postMessage({
      type: "command-result",
      requestId: message.requestId,
      result,
    });
  } catch (error) {
    figma.ui.postMessage({
      type: "command-error",
      requestId: message.requestId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

function postReady() {
  figma.ui.postMessage({
    type: "plugin-ready",
    pluginId: "mc-figma-bridge",
    fileName: figma.root.name,
    pageName: figma.currentPage.name,
  });
}

async function executeCommand(command, args) {
  switch (command) {
    case "get_document_info":
      return getDocumentInfo();
    case "get_selection":
      return getSelection(args);
    case "read_node":
      return readNode(args);
    case "set_text":
      return setText(args);
    case "create_frame":
      return createFrame(args);
    default:
      throw new Error(`Unsupported command: ${command}`);
  }
}

function getDocumentInfo() {
  return {
    fileName: figma.root.name,
    currentPage: serializeNode(figma.currentPage, 1),
    pageCount: figma.root.children.length,
    pages: figma.root.children.map((page) => ({
      id: page.id,
      name: page.name,
      type: page.type,
    })),
  };
}

function getSelection(args) {
  const depth = toDepth(args.depth, 1, 5);
  return {
    page: {
      id: figma.currentPage.id,
      name: figma.currentPage.name,
    },
    selectionCount: figma.currentPage.selection.length,
    selection: figma.currentPage.selection.map((node) => serializeNode(node, depth)),
  };
}

async function readNode(args) {
  const node = await getTargetNode(args.nodeId);
  const depth = toDepth(args.depth, 2, 8);

  return serializeNode(node, depth);
}

async function setText(args) {
  if (typeof args.text !== "string") {
    throw new Error("text must be a string.");
  }

  const node = await getTargetNode(args.nodeId);
  if (node.type !== "TEXT") {
    throw new Error(`Target node must be TEXT, got ${node.type}.`);
  }

  if (node.fontName === figma.mixed) {
    throw new Error("Mixed-font text nodes are not supported by this MVP.");
  }

  await figma.loadFontAsync(node.fontName);
  node.characters = args.text;

  return serializeNode(node, 0);
}

function createFrame(args) {
  const frame = figma.createFrame();
  frame.name = typeof args.name === "string" && args.name.trim() ? args.name : "MCP Frame";

  const width = toPositiveNumber(args.width, 320, 10000);
  const height = toPositiveNumber(args.height, 240, 10000);
  frame.resize(width, height);

  if (typeof args.x === "number") {
    frame.x = args.x;
  }

  if (typeof args.y === "number") {
    frame.y = args.y;
  }

  figma.currentPage.appendChild(frame);
  figma.currentPage.selection = [frame];
  figma.viewport.scrollAndZoomIntoView([frame]);

  return serializeNode(frame, 0);
}

async function getTargetNode(nodeId) {
  if (typeof nodeId === "string" && nodeId.trim()) {
    const node = await getNodeById(nodeId);
    if (!node) {
      throw new Error(`Figma node not found: ${nodeId}`);
    }

    return node;
  }

  const [selected] = figma.currentPage.selection;
  if (!selected) {
    throw new Error("No nodeId provided and nothing is selected in the current Figma page.");
  }

  return selected;
}

async function getNodeById(nodeId) {
  if (typeof figma.getNodeByIdAsync === "function") {
    return figma.getNodeByIdAsync(nodeId);
  }

  return figma.getNodeById(nodeId);
}

function serializeNode(node, depth) {
  const base = {
    id: node.id,
    name: node.name,
    type: node.type,
    visible: "visible" in node ? node.visible : undefined,
    locked: "locked" in node ? node.locked : undefined,
    x: "x" in node ? round(node.x) : undefined,
    y: "y" in node ? round(node.y) : undefined,
    width: "width" in node ? round(node.width) : undefined,
    height: "height" in node ? round(node.height) : undefined,
  };

  if (node.type === "TEXT") {
    base.characters = node.characters;
    base.fontSize = safeMixed(node.fontSize);
    base.fontName = safeMixed(node.fontName);
    base.textAlignHorizontal = node.textAlignHorizontal;
    base.textAlignVertical = node.textAlignVertical;
  }

  if ("fills" in node) {
    base.fills = safeMixed(node.fills);
  }

  if ("strokes" in node) {
    base.strokes = safeMixed(node.strokes);
  }

  if ("layoutMode" in node) {
    base.layoutMode = node.layoutMode;
    base.itemSpacing = node.itemSpacing;
    base.paddingLeft = node.paddingLeft;
    base.paddingRight = node.paddingRight;
    base.paddingTop = node.paddingTop;
    base.paddingBottom = node.paddingBottom;
  }

  if (depth > 0 && "children" in node) {
    base.children = node.children.map((child) => serializeNode(child, depth - 1));
  }

  return stripUndefined(base);
}

function safeMixed(value) {
  if (value === figma.mixed) {
    return "MIXED";
  }

  return value;
}

function stripUndefined(value) {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== undefined));
}

function toDepth(value, fallback, max) {
  if (!Number.isInteger(value)) {
    return fallback;
  }

  return Math.min(Math.max(value, 0), max);
}

function toPositiveNumber(value, fallback, max) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return fallback;
  }

  return Math.min(value, max);
}

function round(value) {
  return Math.round(value * 100) / 100;
}
