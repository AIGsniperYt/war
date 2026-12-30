// Global type declarations for WAR simulation
// This file provides type definitions for TypeScript checking of JavaScript files

/** @typedef {import('./sim/state.js').WorldState} WorldState */
/** @typedef {import('./render/camera.js').Camera} Camera */
/** @typedef {import('./sim/spatial.js').SpatialHash} SpatialHash */
/** @typedef {import('./sim/constants.js').ActionId} ActionId */
/** @typedef {import('./sim/actions.js').ActionDef} ActionDef */
/** @typedef {import('./render/renderer.js').Renderer} Renderer */

/** @type {WorldState} */
declare const worldState: any;

/** @type {Camera} */
declare const camera: any;

/** @type {SpatialHash} */
declare const spatialHash: any;

// Extend Window interface for WAR_BENCH
interface Window {
  world: any;
  WAR_BENCH: {
    log: () => string;
    perf: any;
    world: any;
    sim: any;
  };
}

// Extend Element for our custom properties
interface Element {
  dataset: {
    inspect?: string;
    team?: string;
    brush?: string;
    mode?: string;
    tab?: string;
    preset?: string;
  };
  closest: (selector: string) => Element | null;
}

// Canvas context
interface CanvasRenderingContext2D {
  drawImage: any;
  fillRect: any;
  strokeRect: any;
  fillText: any;
  measureText: any;
  beginPath: any;
  moveTo: any;
  lineTo: any;
  arc: any;
  closePath: any;
  fill: any;
  stroke: any;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  font: string;
  textAlign: string;
  textBaseline: string;
  setTransform: any;
  fillRect: any;
  clearRect: any;
  save: any;
  restore: any;
  translate: any;
  scale: any;
  rotate: any;
  globalAlpha: number;
  setLineDash: (segments: number[]) => void;
  lineDashOffset: number;
  setLineDash: any;
  getLineDash: any;
}

// HTMLCanvasElement extensions
interface HTMLCanvasElement {
  getContext: (contextId: '2d') => CanvasRenderingContext2D | null;
  width: number;
  height: number;
  style: CSSStyleDeclaration;
}

// HTMLElement extensions
interface HTMLElement {
  style: CSSStyleDeclaration;
  classList: DOMTokenList;
  querySelector: (selector: string) => Element | null;
  querySelectorAll: (selector: string) => NodeListOf<Element>;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => void;
  classList: DOMTokenList;
  dataset: DOMStringMap;
  textContent: string | null;
  innerHTML: string;
  value: string;
  checked: boolean;
  disabled: boolean;
  appendChild: (node: Node) => Node;
  removeChild: (node: Node) => Node;
  contains: (node: Node) => boolean;
  getBoundingClientRect: () => DOMRect;
}

// Document extensions
interface Document {
  getElementById: (id: string) => HTMLElement | null;
  querySelector: (selector: string) => Element | null;
  querySelectorAll: (selector: string) => NodeListOf<Element>;
  createElement: (tagName: string) => HTMLElement;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => void;
  body: HTMLElement;
  documentElement: HTMLElement;
}

// Window extensions
interface Window {
  WAR_BENCH: {
    log: () => string;
    perf: any;
    world: any;
    sim: any;
  };
  devicePixelRatio: number;
  innerWidth: number;
  innerHeight: number;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions) => void;
  requestAnimationFrame: (callback: FrameRequestCallback) => number;
  cancelAnimationFrame: (handle: number) => void;
  performance: Performance;
  navigator: Navigator;
  localStorage: Storage;
  sessionStorage: Storage;
  console: Console;
  location: Location;
  history: History;
  document: Document;
  HTMLElement: any;
  HTMLCanvasElement: any;
  CanvasRenderingContext2D: any;
  MouseEvent: any;
  TouchEvent: any;
  WheelEvent: any;
  KeyboardEvent: any;
  Event: any;
  EventTarget: any;
  Node: any;
  Element: any;
  NodeListOf: any;
  HTMLCollectionOf: any;
  DOMStringMap: any;
  DOMTokenList: any;
  CSSStyleDeclaration: any;
  DOMRect: any;
  Performance: any;
  Navigator: any;
  Storage: any;
  Console: any;
  Location: any;
  History: any;
}

// Extend Math for fround
interface Math {
  fround(x: number): number;
}

// JSDoc type annotations for our modules
/** @typedef {Object} WorldState */
/** @typedef {Object} Camera */
/** @typedef {Object} SpatialHash */
/** @typedef {Object} Renderer */
/** @typedef {Object} Simulation */
/** @typedef {Object} WorldState */
/** @typedef {Object} ActionDef */
/** @typedef {Object} SoldierConfig */

// Type guards
declare function isWorldState(obj: any): obj is WorldState;
declare function isCamera(obj: any): obj is Camera;
declare function isSpatialHash(obj: any): obj is SpatialHash;