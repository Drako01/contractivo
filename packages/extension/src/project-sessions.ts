import type { RequestPreview } from '../../core/src/request-preview.ts';
import type { LocalEnvironment } from '../../core/src/environment.ts';
import type { Inventory } from '../../adapters/src/openapi-json.ts';

/** In-memory inventory snapshots; never reads files or crosses workspace roots. */
export class ProjectSessions {
  private root?: string;
  private requestPreview?: RequestPreview;
  private readonly snapshots = new Map<string, Inventory>();
  private readonly environments = new Map<string, LocalEnvironment>();
  private allowed = new Set<string>();

  get selected(): string | undefined {
    return this.root;
  }

  get inventory(): Inventory | undefined {
    return this.root === undefined ? undefined : this.snapshots.get(this.root);
  }

  set inventory(value: Inventory | undefined) {
    if (this.root === undefined) return;
    this.requestPreview = undefined;
    if (value === undefined) this.snapshots.delete(this.root);
    else this.snapshots.set(this.root, value);
  }

  get environment(): LocalEnvironment | undefined {
    return this.root === undefined ? undefined : this.environments.get(this.root);
  }

  set environment(value: LocalEnvironment | undefined) {
    if (this.root === undefined) return;
    this.requestPreview = undefined;
    if (value === undefined) this.environments.delete(this.root);
    else this.environments.set(this.root, value);
  }

  get preview(): RequestPreview | undefined {
    return this.requestPreview;
  }

  set preview(value: RequestPreview | undefined) {
    if (!this.root || !this.inventory || !this.environment) return;
    this.requestPreview = value;
  }

  select(root: string): void {
    if (!this.allowed.has(root)) throw new Error('PROJECT_NOT_AVAILABLE');
    if (this.root !== root) this.requestPreview = undefined;
    this.root = root;
  }

  reconcile(roots: readonly string[], trusted: boolean): void {
    this.allowed = new Set(trusted ? roots : []);
    for (const root of this.snapshots.keys()) {
      if (!this.allowed.has(root)) this.snapshots.delete(root);
    }
    for (const root of this.environments.keys()) {
      if (!this.allowed.has(root)) this.environments.delete(root);
    }
    if (this.root !== undefined && !this.allowed.has(this.root)) {
      this.root = undefined;
      this.requestPreview = undefined;
    }
  }
}
