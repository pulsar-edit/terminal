import { CommandEvent, CompositeDisposable, Disposable, Dock, Pane, PaneItem, WorkspaceCenter, WorkspaceOpenOptions } from 'atom';
import { TerminalElement } from './element';
import { TerminalModel } from './model';
import { type TreeViewService } from './tree-view-service';
type OpenOptions = WorkspaceOpenOptions & {
    target?: HTMLElement | EventTarget | null;
    cwd?: string;
};
type FocusTarget = {
    type: 'item';
    item: PaneItem;
} | {
    type: 'element';
    element: HTMLElement;
};
export default class Terminal {
    static previousFocus: FocusTarget | null;
    static subscriptions: CompositeDisposable;
    static terminals: Set<TerminalModel>;
    static config: Record<string, unknown>;
    static activated: boolean;
    static activate(_state: unknown): void;
    static describeFocus(target: EventTarget | null): FocusTarget | null;
    static inferTerminalModel(event?: CommandEvent): TerminalModel | undefined;
    static inferTerminalElement(event: CommandEvent): TerminalElement | null;
    static open(uri: string, rawOptions?: OpenOptions): Promise<TerminalModel>;
    static createPaneForSplit(options: OpenOptions): Pane | undefined;
    static destroyPaneIfEmpty(pane?: Pane): void;
    static getWorkspaceLocationContainer(location?: string): Dock | WorkspaceCenter;
    static getActiveWorkspaceLocation(activeContainer?: Dock | WorkspaceCenter): "left" | "right" | "bottom" | "center" | undefined;
    static close(): void;
    static restart(event?: CommandEvent): void;
    static copy(event?: CommandEvent): void;
    static paste(event?: CommandEvent): void;
    static selectAll(event?: CommandEvent): void;
    static clear(event?: CommandEvent): void;
    /**
     * Service function for opening a terminal.
     */
    static openTerminal(options?: OpenOptions): Promise<TerminalModel>;
    /**
     * Function for sending a signal to the active terminal.
     *
     * It's risky to allow arbitrary control of a terminal to another package.
     * The `run` method gets around it by prompting the user with the exact
     * command that was requested to run. This method gets around it by allowing
     * only one of three signals: `SIGINT`, `SIGQUIT`, or `SIGTERM`.
     */
    static sendSignal(signal: string): Promise<false | undefined>;
    static canRunCommands(commands: string[]): Promise<unknown>;
    /**
     * Service function which opens a terminal and runs the given commands.
     *
     * Configuration determines whether a new terminal is opened or an existing
     * terminal is reused.
     *
     * Returns a boolean indicating whether the commands actually ran. There are
     * several reasons why the commands might not run, including: (a) the
     * terminal wasn’t yet active, and (b) the user might not have approved the
     * requested commands.
     */
    static runCommands(commands: string[]): Promise<boolean>;
    static openInCenterOrDock(centerOrDock: {
        getActivePane(): Pane;
    }, options?: OpenOptions): Promise<TerminalModel>;
    static getPath(target: HTMLElement | undefined | null): string | null;
    static addDefaultPosition(options?: OpenOptions): OpenOptions;
    static deactivate(): void;
    static updateTheme(): void;
    static deserializeTerminalModel(serializedModel: {
        uri: string;
    }): TerminalModel | undefined;
    static exitAllTerminals(): void;
    static insertSelection(): void;
    static runSelection(): Promise<void>;
    static performOnActiveTerminal(operation: (term: TerminalModel) => unknown, { create }?: {
        create?: boolean;
    }): Promise<void>;
    static getOrCreateActiveTerminal(): Promise<TerminalModel>;
    static getActiveTerminal(): TerminalModel | undefined;
    static getSelectedText(): string;
    static focus(): void;
    static focusNext(): void;
    static focusPrevious(): void;
    static unfocus(): void;
    static generateUri(params?: Record<string, string>): string;
    static provideTerminalService(): {
        run: (commands: string[]) => Promise<boolean>;
        open: () => Promise<TerminalModel>;
    };
    /**
     * Provide the `platformioIDETerminal` service.
     */
    static providePlatformioIDETerminalService(): {
        run: (commands: string[]) => Promise<boolean>;
        open: () => Promise<TerminalModel>;
        getTerminalViews: () => TerminalModel[];
        updateProcessEnv: (_vars: Record<string, string>) => void;
    };
    static consumeTreeView(service: TreeViewService): Disposable;
}
export {};
