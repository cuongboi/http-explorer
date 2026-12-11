// Messages between the extension host and the Svelte webview.
// Imported by both sides; keep it free of runtime dependencies.
import type { GlobalBlock, Header, HttpRequestModel, HttpResponseModel, ResolvedRequest, ScriptResult, StreamEvent, TestResult } from '../core/model';
import type { RequestPatch } from '../core/serializer';
import type { AuthConfig, AuthType } from '../core/auth';

export type { AuthConfig, AuthType, StreamEvent, GlobalBlock, Header, HttpRequestModel, HttpResponseModel, ResolvedRequest, RequestPatch, ScriptResult, TestResult };

export type CodeMode = 'resolved' | 'template';

export interface FileModel {
  fileName: string;
  version: number;
  requests: HttpRequestModel[];
  globals: GlobalBlock;
}

export interface SuggestionItem {
  label: string;
  insert: string;
  detail?: string;
  kind: string;
}

export type HostToWebview =
  | { type: 'model'; model: FileModel }
  | { type: 'sending'; index: number }
  | { type: 'response'; index: number; request: ResolvedRequest; response?: HttpResponseModel; error?: string; scripts?: ScriptResult; stream?: StreamEvent[] }
  | { type: 'streamEvent'; index: number; event: StreamEvent }
  /** Runtime variables set by scripts (values as short display strings). */
  | { type: 'vars'; file: Record<string, string>; global: Record<string, string> }
  | { type: 'code'; id: number; code?: string; error?: string }
  /** Answer to pickFile / statFile: path relative to the .http file, size in bytes, or missing. */
  | { type: 'file'; id: number; path?: string; size?: number; missing?: boolean }
  | { type: 'preview'; index: number; request?: ResolvedRequest; error?: string }
  | { type: 'environments'; names: string[]; selected?: string }
  | { type: 'suggestions'; id: number; items: SuggestionItem[] }
  | { type: 'fakeSamples'; id: number; samples: string[] }
  | { type: 'fakeCatalog'; entries: { path: string; module: string; sample?: string }[] }
  | { type: 'focusRequest'; index: number };

export type WebviewToHost =
  | { type: 'ready' }
  | { type: 'edit'; index: number; version: number; patch: RequestPatch }
  | { type: 'send'; index: number }
  | { type: 'sendAll' }
  | { type: 'cancel'; index: number }
  | { type: 'streamSend'; index: number; data: string }
  | { type: 'preview'; index: number }
  | { type: 'addRequest'; afterIndex?: number }
  | { type: 'deleteRequest'; index: number }
  | { type: 'duplicateRequest'; index: number }
  | { type: 'revealInText'; index: number }
  | { type: 'openAsText' }
  | { type: 'openResponseInEditor'; index: number }
  | { type: 'selectEnvironment'; name?: string }
  | { type: 'suggest'; id: number; index: number; field: 'url' | 'headerKey' | 'headerValue' | 'variable' | 'fake'; prefix: string; headerKey?: string }
  | { type: 'fakeSample'; id: number; path: string }
  | { type: 'fakeCatalog' }
  | { type: 'codegen'; id: number; index: number; target: string; mode: CodeMode; redact: boolean }
  | { type: 'openCode'; code: string; languageId: string }
  | { type: 'clearVars'; scope: 'file' | 'all' }
  | { type: 'pickFile'; id: number }
  | { type: 'statFile'; id: number; path: string };
