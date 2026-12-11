// Shared data model. This folder must never import 'vscode', so the MCP
// server (a separate Node process) can reuse it.

export interface Header {
  key: string;
  value: string;
  /** Written as `# key: value` (kept in the file, not sent). */
  disabled?: boolean;
  /** A non-header comment line kept verbatim between headers. Hidden in the UI. */
  raw?: string;
}

export interface LineRange {
  /** 0-based, inclusive */
  start: number;
  /** 0-based, inclusive */
  end: number;
}

export interface HttpRequestModel {
  /** Position of the request in the file (0-based). Stable within one parse. */
  index: number;
  /** Display name: # @name, separator comment, or "METHOD url". */
  name: string;
  /** Value of `# @name`, if any. Used for named-response references. */
  metaName?: string;
  method: string;
  url: string;
  httpVersion?: string;
  headers: Header[];
  body: string;
  /** `# @key value` metadata lines in the preamble. */
  metadata: Record<string, string>;
  /** Raw lines before the request line (comments, metadata, vars, scripts). */
  preamble: string[];
  /** Raw lines after the body that we keep untouched (asserts `??`, handlers `> {% %}`). */
  trailer: string[];
  /** Lines of the whole block, excluding the `###` separator line. */
  range: LineRange;
  /** Line of the request line itself. */
  requestLine: number;
  /** Comment text after `###`, if any. */
  separatorComment?: string;
  /** Set for WS/SSE/GRPC/MQTT/AMQP requests: sent as a stream, not a single HTTP exchange. */
  protocol?: StreamProtocol;
  /** Kept for compatibility; no parsed method is unsupported today. */
  unsupported?: boolean;
  /** Code of the first `{{ ... }}` block in the preamble (pre-request script). */
  preScript?: string;
  /** Code of the `> {% ... %}` block in the trailer (post-response script). */
  postScript?: string;
}

export interface GlobalBlock {
  /** `@name = value` variables, in file order (may contain {{ }}). */
  variables: { name: string; value: string }[];
  metadata: Record<string, string>;
  /** Script blocks `{{ ... }}` in global regions. */
  scripts: string[];
  /** `# @import ./other.http` paths, in file order. */
  imports: string[];
  range?: LineRange;
}

export interface ParsedHttpFile {
  requests: HttpRequestModel[];
  globals: GlobalBlock;
  lineCount: number;
  eol: '\n' | '\r\n';
}

export interface ResolvedRequest {
  method: string;
  url: string;
  headers: Header[];
  /** Text body after variable substitution; binary parts are represented by placeholders in `bodyPreview`. */
  body?: string | Uint8Array;
  bodyPreview?: string;
}

export interface HttpResponseModel {
  status: number;
  statusText: string;
  headers: Header[];
  /** Body decoded as text (UTF-8), possibly truncated for preview. */
  body: string;
  /** true when `body` was truncated. */
  truncated: boolean;
  /** Base64 for image responses so the UI can preview them. */
  imageBase64?: string;
  contentType: string;
  size: number;
  timeMs: number;
  parsedBody?: unknown;
}

export interface TestResult {
  name: string;
  passed: boolean;
  error?: string;
}

/** Output of the pre-request and post-response scripts of one run. */
export interface ScriptResult {
  logs: string[];
  tests: TestResult[];
  /** Error thrown by the post-response script (the response is still kept). */
  error?: string;
}

export type StreamProtocol = 'ws' | 'sse' | 'grpc' | 'mqtt' | 'amqp';

export interface StreamEvent {
  kind: 'open' | 'message' | 'error' | 'close';
  /** For messages: received (`in`) or sent (`out`). */
  dir?: 'in' | 'out';
  data?: string;
  /** Topic, SSE event name, queue… */
  meta?: Record<string, unknown>;
  at: number;
}

export interface SendResult {
  request: ResolvedRequest;
  /** Message log of a streaming request (WS, SSE, gRPC, MQTT, AMQP). */
  stream?: StreamEvent[];
  response?: HttpResponseModel;
  error?: string;
  scripts?: ScriptResult;
}

export const HTTP_METHODS = [
  'GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS', 'CONNECT', 'TRACE',
  'PROPFIND', 'PROPPATCH', 'COPY', 'MOVE', 'LOCK', 'UNLOCK', 'CHECKOUT', 'REPORT',
  'MERGE', 'MKACTIVITY', 'MKWORKSPACE', 'VERSION-CONTROL',
];

/** Streaming protocols written as the request method. */
export const STREAMING_METHODS = ['WS', 'SSE', 'GRPC', 'MQTT', 'AMQP'];
