'use strict';

var atom$1 = require('atom');
var config = require('./config.js');
var element = require('./element.js');
var model = require('./model.js');
var utils = require('./utils.js');
var treeViewService = require('./tree-view-service.js');
var log = require('./log.js');

const VALID_LOCATIONS = [
    'center',
    'left',
    'right',
    'bottom'
];
function isValidLocation(str) {
    if (str === undefined)
        return false;
    return VALID_LOCATIONS.includes(str);
}
class Terminal {
    static activate(_state) {
        this.activated = true;
        this.subscriptions = new atom$1.CompositeDisposable();
        this.terminals = new Set();
        element.registerTerminalElement();
        log.initialize();
        // Attempt to detect the correct shell on Windows, but only if we haven't
        // done so on a previous activation.
        config.possiblySetAutoShell();
        // Some context-menu commands open a terminal via split. If any of them are
        // invoked from the tree view, ensure the splits target the workspace
        // center rather than the left/right dock.
        //
        // Also, if we're invoking from the tree view, ensure we set the right
        // directory as the `cwd`.
        function resolveOptionsForContextMenuSplit(target) {
            let result = {};
            if (!(target instanceof HTMLElement))
                return result;
            if (target?.closest('.tree-view')) {
                result.target = atom.workspace.getActiveTextEditor()?.getElement();
                let li = target.closest('li[is="tree-view-directory"]');
                if (li) {
                    result.cwd = li.querySelector('[data-path]')?.dataset?.path;
                }
            }
            else {
                let paneContainerElement = target.closest('atom-pane-container, atom-panel-container');
                if (paneContainerElement) {
                    if (paneContainerElement.matches('atom-panel-container')) {
                        let location = paneContainerElement.className;
                        if (isValidLocation(location)) {
                            result.location = location;
                        }
                    }
                    else {
                        // Must be an `atom-pane-container`, meaning it's the workspace
                        // center.
                        result.location = 'center';
                    }
                }
            }
            return result;
        }
        this.subscriptions.add(
        // Register a view provider for the terminal emulator.
        atom.views.addViewProvider(model.TerminalModel, (model) => {
            // Not `new TerminalElement()`: direct construction of a registered
            // custom element class is stricter than `document.createElement`
            // about satisfying native `[[Construct]]` semantics, and throws
            // "Illegal constructor" depending on how the class got compiled.
            // `create()` uses the same `document.createElement` path as
            // everywhere else this element gets built.
            let element$1 = element.TerminalElement.create();
            element$1.initialize(model);
            return element$1;
        }), 
        // Add an opener for the terminal emulator.
        atom.workspace.addOpener((uri) => {
            if (!uri.startsWith(utils.BASE_URI))
                return undefined;
            let item = new model.TerminalModel({
                uri,
                terminals: this.terminals
            });
            return item;
        }), 
        // Keep track of where terminal pane items are moved.
        atom.workspace.observePanes((pane) => {
            this.subscriptions.add(pane.observeItems((item) => {
                if (model.TerminalModel.is(item)) {
                    item.moveToPane(pane);
                }
                utils.recalculateActive(this.terminals);
            }));
            utils.recalculateActive(this.terminals);
        }), 
        // Add callbacks to run for current and future active items on active
        // panes.
        atom.workspace.observeActivePaneItem((item) => {
            // Move focus into the terminal when the item is a terminal item.
            if (model.TerminalModel.is(item)) {
                item.focusTerminal();
            }
            utils.recalculateActive(this.terminals);
        }), 
        // Commands.
        atom.commands.add('atom-workspace', {
            // Focuses the active terminal; if there is no active terminal, creates
            // a new terminal in the default location and focuses it.
            'terminal:focus': () => this.focus(),
            'terminal:open': () => {
                this.open(this.generateUri(), this.addDefaultPosition());
            },
            // Close the active terminal.
            'terminal:close': () => {
                this.close();
            },
            'terminal:open-center': () => {
                this.openInCenterOrDock(atom.workspace.getCenter());
            },
            'terminal:open-split-up': () => {
                this.open(this.generateUri(), { split: 'up' });
            },
            'terminal:open-split-down': () => {
                this.open(this.generateUri(), { split: 'down' });
            },
            'terminal:open-split-left': () => {
                this.open(this.generateUri(), { split: 'left' });
            },
            'terminal:open-split-right': () => {
                this.open(this.generateUri(), { split: 'right' });
            },
            'terminal:open-bottom-dock': () => {
                this.openInCenterOrDock(atom.workspace.getBottomDock());
            },
            'terminal:open-left-dock': () => {
                this.openInCenterOrDock(atom.workspace.getLeftDock());
            },
            'terminal:open-right-dock': () => {
                this.openInCenterOrDock(atom.workspace.getRightDock());
            },
            'terminal:close-all': () => {
                this.exitAllTerminals();
            },
            'terminal:insert-selected-text': () => {
                this.insertSelection();
            },
            'terminal:run-selected-text': () => {
                this.runSelection();
            },
            'terminal:focus-next': () => this.focusNext(),
            'terminal:focus-previous': () => this.focusPrevious()
        }), atom.commands.add(`[${element.TERMINAL_ELEMENT_ATTRIBUTE}]`, {
            'core:copy': (event) => {
                return this.copy(event);
            },
            'core:paste': (event) => {
                return this.paste(event);
            },
            'core:select-all': (event) => {
                return this.selectAll(event);
            },
            'terminal:send-sigint': (event) => {
                let element = this.inferTerminalElement(event);
                if (!element || !element.terminal)
                    return;
                return element.sendSignal('SIGINT');
            },
            'terminal:set-selection-as-find-pattern': (event) => {
                let element = this.inferTerminalElement(event);
                if (!element || !element.terminal)
                    return;
                let selection = element.terminal.getSelection();
                let didShow = element.showFind(selection);
                if (!didShow)
                    event.abortKeyBinding();
            },
            'terminal:restart': (event) => {
                return this.restart(event);
            },
            'terminal:unfocus': () => {
                return this.unfocus();
            },
            'terminal:clear': (event) => {
                return this.clear(event);
            },
            'terminal:find': (event) => {
                let element = this.inferTerminalElement(event);
                if (!element)
                    return;
                let didShow = element.showFind();
                if (!didShow)
                    event.abortKeyBinding();
            },
            'terminal:find-next': (event) => {
                let element = this.inferTerminalElement(event);
                if (!element)
                    return;
                let didRespond = element.findNext();
                if (!didRespond)
                    event.abortKeyBinding();
            },
            'terminal:find-previous': (event) => {
                let element = this.inferTerminalElement(event);
                if (!element)
                    return;
                let didRespond = element.findPrevious();
                if (!didRespond)
                    event.abortKeyBinding();
            }
        }), atom.commands.add('.terminal-find-palette atom-text-editor', {
            'core:cancel': (event) => {
                let element = this.inferTerminalElement(event);
                if (!element)
                    return;
                let didHide = element.hideFind();
                if (!didHide)
                    event.abortKeyBinding();
            }
        }), 
        // Commands for the right-click context menu.
        //
        // Invocations from the tree view have special behavior. If we can infer
        // a project path, we'll use that as the `cwd` for the new terminal.
        //
        // Invocations from within an editor will use the active file's directory
        // (if applicable) as `cwd`, falling back to the project root.
        atom.commands.add("atom-text-editor, .tree-view, .tab-bar", {
            "terminal:open-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, this.addDefaultPosition({ ...opts, target }));
                }
            },
            "terminal:open-center-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { ...opts, location: 'center' });
                }
            },
            "terminal:open-split-up-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { split: "up", ...opts, location: 'center' });
                }
            },
            "terminal:open-split-down-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { split: "down", ...opts, location: "center" });
                }
            },
            "terminal:open-split-left-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { split: "left", ...opts, location: "center" });
                }
            },
            "terminal:open-split-right-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { split: "right", ...opts, location: "center" });
                }
            },
            "terminal:open-split-bottom-dock-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { ...opts, location: "bottom" });
                }
            },
            "terminal:open-split-left-dock-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { ...opts, location: "left" });
                }
            },
            "terminal:open-split-right-dock-context-menu": {
                hiddenInCommandPalette: true,
                didDispatch: ({ target }) => {
                    let { cwd, ...opts } = resolveOptionsForContextMenuSplit(target);
                    let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
                    this.open(uri, { ...opts, location: "right" });
                }
            },
        }));
        let debouncedUpdateTheme = utils.debounce(() => this.updateTheme());
        this.subscriptions.add(
        // Immediately apply new theme colors if anything changes in the
        // "appearance" section.
        atom.config.onDidChange('terminal.appearance', debouncedUpdateTheme), 
        // Immediately apply new theme colors if the user changes their syntax or
        // UI theme.
        atom.themes.onDidChangeActiveThemes(debouncedUpdateTheme), 
        // This should catch any changes to the user’s `styles.less`. (Strangely,
        // when the user edits their `styles.less`, it's removed and re-added
        // rather than updated, it would seem.)
        atom.styles.onDidAddStyleElement(debouncedUpdateTheme));
        let docks = [
            atom.workspace.getRightDock(),
            atom.workspace.getLeftDock(),
            atom.workspace.getBottomDock()
        ];
        let dockDisposables = docks.map((dock) => {
            return dock.observeVisible((visible) => {
                if (visible) {
                    let item = dock.getActivePaneItem();
                    if (model.TerminalModel.is(item)) {
                        item.focusTerminal();
                    }
                }
                utils.recalculateActive(this.terminals);
            });
        });
        this.subscriptions.add(...dockDisposables);
        let workspaceElement = atom.views.getView(atom.workspace);
        let onFocusIn = (event) => {
            let next = this.describeFocus(event.target);
            if (next)
                this.previousFocus = next;
        };
        workspaceElement.addEventListener('focusin', onFocusIn);
        this.subscriptions.add(new atom$1.Disposable(() => {
            workspaceElement.removeEventListener('focusin', onFocusIn);
        }));
    }
    static describeFocus(target) {
        if (!(target instanceof HTMLElement))
            return null;
        // We only care about it if it came from outside of a terminal.
        if (target.closest(`[${element.TERMINAL_ELEMENT_ATTRIBUTE}]`))
            return null;
        for (let item of atom.workspace.getPaneItems()) {
            if (atom.views.getView(item)?.contains(target)) {
                return { type: 'item', item: item };
            }
        }
        return { type: 'element', element: target };
    }
    static inferTerminalModel(event) {
        if (!event) {
            return this.getActiveTerminal();
        }
        let element = this.inferTerminalElement(event);
        return element?.getModel() ?? this.getActiveTerminal();
    }
    static inferTerminalElement(event) {
        if (!event.target || !(event.target instanceof HTMLElement))
            return null;
        return event.target.closest(`[${element.TERMINAL_ELEMENT_ATTRIBUTE}]`);
    }
    static async open(uri, rawOptions = {}) {
        let url = new URL(uri);
        // When calling `atom.workspace.open` with a URI, Pulsar does not consider
        // the active pane container when choosing a location for the new item. So
        // we must force it to do so by inspecting the active pane container and
        // turning it into a string suitable for passing to `options.location`.
        let options = { ...rawOptions };
        options.location ??= this.getActiveWorkspaceLocation();
        if (options.target && (options.target instanceof HTMLElement) && !url.searchParams.has('cwd')) {
            let cwd = this.getPath(options.target);
            if (cwd) {
                url.searchParams.set('cwd', cwd);
            }
        }
        // `atom.workspace.open` won't create a new pane when asked to split up or
        // to the left, so we may have to create it ourselves.
        let createdPane = this.createPaneForSplit(options);
        if (createdPane) {
            options.pane = createdPane;
            delete options.split;
        }
        log.debug('Opening terminal with options:', options, url.href);
        try {
            let item = await atom.workspace.open(url.href, options);
            if (!item)
                this.destroyPaneIfEmpty(createdPane);
            return item;
        }
        catch (err) {
            this.destroyPaneIfEmpty(createdPane);
            throw err;
        }
    }
    // `atom.workspace.open` creates a new pane when asked to split `down` or
    // `right`, but not when asked to split `up` or `left`; in those directions,
    // when there's no existing sibling pane to target, it silently opens the
    // item in the current pane instead. (Compare `Pane::findTopmostSibling` to
    // `Pane::findOrCreateBottommostSibling` in the Pulsar source.)
    //
    // We can't fix that asymmetry without changing the behavior of
    // `Workspace::open` for everyone, but we can work around it here: when
    // `atom.workspace.open` would decline to make a new pane, we make one
    // ourselves and tell it to use that pane instead.
    //
    // Returns the newly created pane, or `undefined` if we didn't need to create
    // one.
    static createPaneForSplit(options) {
        if (options.pane)
            return undefined;
        if (options.split !== 'up' && options.split !== 'left')
            return undefined;
        let container = this.getWorkspaceLocationContainer(options.location);
        let pane = container?.getActivePane();
        if (!pane)
            return undefined;
        // If a pane already exists in that direction, `atom.workspace.open` will
        // do the right thing on its own.
        let sibling = options.split === 'up' ?
            pane.findTopmostSibling() :
            pane.findLeftmostSibling();
        if (sibling !== pane)
            return undefined;
        return options.split === 'up' ? pane.splitUp() : pane.splitLeft();
    }
    // If we created a pane in anticipation of an item that never arrived, clean
    // it up instead of leaving an empty pane behind.
    static destroyPaneIfEmpty(pane) {
        if (!pane || pane.getItems().length > 0)
            return;
        pane.destroy();
    }
    static getWorkspaceLocationContainer(location) {
        switch (location) {
            case 'center':
                return atom.workspace.getCenter();
            case 'bottom':
                return atom.workspace.getBottomDock();
            case 'left':
                return atom.workspace.getLeftDock();
            case 'right':
                return atom.workspace.getRightDock();
            default:
                return atom.workspace.getActivePaneContainer();
        }
    }
    static getActiveWorkspaceLocation(activeContainer) {
        activeContainer ??= atom.workspace.getActivePaneContainer();
        switch (activeContainer) {
            case atom.workspace.getCenter():
                return 'center';
            case atom.workspace.getBottomDock():
                return 'bottom';
            case atom.workspace.getLeftDock():
                return 'left';
            case atom.workspace.getRightDock():
                return 'right';
            default:
                return undefined;
        }
    }
    static close() {
        let active = this.getActiveTerminal();
        if (!active)
            return;
        active.exit();
    }
    static restart(event) {
        let model = this.inferTerminalModel(event);
        if (!model)
            return;
        model.restartPtyProcess();
    }
    static copy(event) {
        let model = this.inferTerminalModel(event);
        if (!model)
            return;
        let text = model.getSelection();
        atom.clipboard.write(text ?? '');
    }
    static paste(event) {
        let model = this.inferTerminalModel(event);
        if (!model)
            return;
        let textToPaste = atom.clipboard.read();
        model.paste(textToPaste);
    }
    static selectAll(event) {
        let model = this.inferTerminalModel(event);
        if (!model)
            return;
        model.selectAll();
    }
    static clear(event) {
        let model = this.inferTerminalModel(event);
        if (!model)
            return;
        model.clear();
    }
    /**
     * Service function for opening a terminal.
     */
    static async openTerminal(options = {}) {
        options = this.addDefaultPosition(options);
        let result = await this.open(this.generateUri(), options);
        result.focusTerminal();
        return result;
    }
    /**
     * Function for sending a signal to the active terminal.
     *
     * It's risky to allow arbitrary control of a terminal to another package.
     * The `run` method gets around it by prompting the user with the exact
     * command that was requested to run. This method gets around it by allowing
     * only one of three signals: `SIGINT`, `SIGQUIT`, or `SIGTERM`.
     */
    // TODO: Not yet exposed as part of a service; needs discussion.
    static async sendSignal(signal) {
        if (!model.isSafeSignal(signal))
            return;
        let terminal = this.getActiveTerminal();
        if (!terminal || !terminal.element)
            return false;
        await terminal.element.ready();
        terminal.element.sendSignal(signal);
    }
    static async canRunCommands(commands) {
        let serializedCommands = JSON.stringify(commands);
        if ((config.Config.get('advanced.allowedCommands') ?? []).includes(serializedCommands)) {
            return true;
        }
        let disposable = undefined;
        return new Promise((resolve) => {
            let notification = atom.notifications.addInfo('Terminal: Approve commands', {
                description: `A package wants to run the command(s) above. If this is OK, click **Allow Once**. You may also choose **Allow Always** to remember your approval for this specific list of commands.`,
                detail: commands.join('\n'),
                dismissable: true,
                buttons: [
                    {
                        text: 'Refuse',
                        className: 'btn-error',
                        onDidClick() {
                            disposable?.dispose();
                            notification.dismiss();
                            resolve(false);
                        }
                    },
                    {
                        text: 'Allow Once',
                        onDidClick() {
                            disposable?.dispose();
                            notification.dismiss();
                            resolve(true);
                        }
                    },
                    {
                        text: 'Allow Always',
                        onDidClick() {
                            disposable?.dispose();
                            let allowedCommands = config.Config.get('advanced.allowedCommands') ?? [];
                            config.Config.set('advanced.allowedCommands', [...allowedCommands, serializedCommands]);
                            notification.dismiss();
                            resolve(true);
                        }
                    }
                ]
            });
            // If the user dismisses the notification via the close icon, it'll be
            // treated the same as if they'd clicked “Refuse.”
            //
            // If one of the other buttons is clicked first, in theory this
            // disposable will be disposed of before it can execute.
            disposable = notification.onDidDismiss(() => {
                disposable?.dispose();
                resolve(false);
            });
        });
    }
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
    static async runCommands(commands) {
        let terminal;
        if (config.Config.get('behavior.runInActive')) {
            terminal = this.getActiveTerminal();
        }
        if (!terminal) {
            terminal = await this.open(this.generateUri(), this.addDefaultPosition());
        }
        if (!terminal.element)
            return false;
        await terminal.element.ready();
        // Ensure these commands are approved by the user — either already
        // whitelisted or shown to the user in a prompt so that they can
        // approve/reject.
        if (!(await this.canRunCommands(commands))) {
            return false;
        }
        for (let command of commands) {
            terminal.run(command);
        }
        return true;
    }
    // TODO: This approach can be vastly simplified.
    static async openInCenterOrDock(centerOrDock, options = {}) {
        let location = undefined;
        switch (centerOrDock) {
            case atom.workspace.getBottomDock():
                location = 'bottom';
                break;
            case atom.workspace.getLeftDock():
                location = 'left';
                break;
            case atom.workspace.getRightDock():
                location = 'right';
                break;
            case atom.workspace.getCenter():
                location = 'center';
                break;
            default:
                location = undefined;
        }
        options.location ??= location;
        let { cwd, ...opts } = options;
        let uri = cwd ? this.generateUri({ cwd }) : this.generateUri();
        return await this.open(uri, opts);
    }
    // Given an element that the user clicked on, attempt to infer a path.
    static getPath(target) {
        if (!target) {
            let [firstPath] = atom.project.getPaths();
            return firstPath ?? null;
        }
        let treeView = target.closest('.tree-view');
        if (treeView) {
            let selected = treeView.querySelector('.selected > .list-item > .name, .selected > .name');
            return selected?.dataset.path ?? null;
        }
        let tab = target.closest('.tab-bar > tab');
        if (tab) {
            let title = tab.querySelector('.title');
            return title?.dataset.path ?? null;
        }
        let textEditor = target.closest('atom-text-editor');
        if (textEditor && typeof textEditor.getModel === 'function') {
            let model = textEditor.getModel();
            return model.getPath?.() ?? null;
        }
        return null;
    }
    // Given an existing set of options to pass to `atom.workspace.open`,
    // augments it with the default destination, if needed.
    static addDefaultPosition(options = {}) {
        let position = config.Config.get('behavior.defaultContainer');
        switch (position) {
            case 'Center': {
                let pane = atom.workspace.getActivePane();
                if (pane && !('pane' in options)) {
                    options.pane = pane;
                }
                break;
            }
            case 'Split Up':
                if (!('split' in options)) {
                    options.split = 'up';
                }
                break;
            case 'Split Down':
                if (!('split' in options)) {
                    options.split = 'down';
                }
                break;
            case 'Split Left':
                if (!('split' in options)) {
                    options.split = 'left';
                }
                break;
            case 'Split Right':
                if (!('split' in options)) {
                    options.split = 'right';
                }
                break;
            case 'Bottom Dock': {
                let pane = atom.workspace.getBottomDock().getActivePane();
                if (pane && !('pane' in options)) {
                    options.pane = pane;
                }
                break;
            }
            case 'Left Dock': {
                let pane = atom.workspace.getLeftDock().getActivePane();
                if (pane && !('pane' in options)) {
                    options.pane = pane;
                }
                break;
            }
            case 'Right Dock': {
                let pane = atom.workspace.getRightDock().getActivePane();
                if (pane && !('pane' in options)) {
                    options.pane = pane;
                }
                break;
            }
        }
        return options;
    }
    static deactivate() {
        this.exitAllTerminals();
        log.destroy();
        this.subscriptions?.dispose();
    }
    static updateTheme() {
        for (let terminal of this.terminals) {
            terminal.updateTheme();
        }
    }
    static deserializeTerminalModel(serializedModel) {
        // TODO: Because config schema is provided at runtime, we must activate
        // this package before we can read the `relaunchTerminalsOnStartup` value.
        // This contradicts our stated desire to wait to activate until the
        // `core:loaded-shell-environment` hook. Look for a way around this.
        let pack = atom.packages.enablePackage('terminal');
        if (!pack)
            return;
        // @ts-ignore Undocumented.
        pack.preload();
        // @ts-ignore Undocumented.
        pack.activateNow();
        if (!config.Config.get('behavior.relaunchTerminalsOnStartup')) {
            return;
        }
        return new model.TerminalModel({
            uri: serializedModel.uri,
            terminals: this.terminals
        });
    }
    static exitAllTerminals() {
        for (let terminal of this.terminals) {
            terminal.exit();
        }
    }
    static insertSelection() {
        let selection = this.getSelectedText();
        if (!selection)
            return;
        this.performOnActiveTerminal(term => term.paste(selection));
    }
    static async runSelection() {
        let selection = this.getSelectedText();
        if (!selection)
            return;
        this.performOnActiveTerminal(term => term.run(selection), { create: true });
    }
    static async performOnActiveTerminal(operation, { create = false } = {}) {
        let terminal = create ? (await this.getOrCreateActiveTerminal()) : this.getActiveTerminal();
        if (!terminal)
            return;
        operation(terminal);
    }
    static async getOrCreateActiveTerminal() {
        let activeTerminal = this.getActiveTerminal();
        if (!activeTerminal) {
            activeTerminal = await this.openTerminal();
        }
        return activeTerminal;
    }
    static getActiveTerminal() {
        return Array.from(this.terminals).find(term => term.isActive());
    }
    static getSelectedText() {
        let editor = atom.workspace.getActiveTextEditor();
        if (!editor)
            return '';
        let selectedText = '';
        let selection = editor.getSelectedText();
        if (selection) {
            selectedText = selection.replace(/[\r\n]+$/, '');
        }
        else {
            let cursor = editor.getCursorBufferPosition();
            if (cursor) {
                let line = editor.lineTextForBufferRow(cursor.row);
                selectedText = line;
                editor.moveDown(1); // TODO: ?
            }
        }
        return selectedText;
    }
    static focus() {
        if (this.terminals.size === 0) {
            this.openTerminal();
            return;
        }
        let activeTerminal = Array.from(this.terminals)
            .find(term => term.activeIndex === 0);
        activeTerminal?.focusTerminal(true);
    }
    static focusNext() {
        if (this.terminals.size === 0) {
            this.openTerminal();
            return;
        }
        let list = Array.from(this.terminals);
        let nextIndex = list.findIndex(t => t.activeIndex === 0) + 1;
        if (nextIndex >= list.length) {
            nextIndex -= list.length;
        }
        list[nextIndex].focusTerminal(true);
    }
    static focusPrevious() {
        if (this.terminals.size === 0) {
            this.openTerminal();
            return;
        }
        let list = Array.from(this.terminals);
        let prevIndex = list.findIndex(t => t.activeIndex === 0) - 1;
        if (prevIndex < 0) {
            prevIndex += list.length;
        }
        list[prevIndex].focusTerminal(true);
    }
    static unfocus() {
        let target = this.previousFocus;
        if (target?.type === 'item') {
            let pane = atom.workspace.paneForItem(target.item);
            if (pane) {
                pane.activateItem(target.item);
                pane.activate();
                return;
            }
        }
        if (target?.type === 'element' && target.element.isConnected) {
            target.element.focus();
            return;
        }
        // Fall back to focusing the workspace as a whole; this will at least make
        // most keybindings work.
        atom.views.getView(atom.workspace).focus();
    }
    static generateUri(params = {}) {
        return utils.generateUri(params);
    }
    // SERVICES
    // ========
    static provideTerminalService() {
        return {
            run: (commands) => {
                return this.runCommands(commands);
            },
            open: () => {
                return this.openTerminal();
            }
            // TODO: Determine if it's safe to expose `sendSignal` via this service.
            // It overlaps with `run` and technically should use some of the same
            // security tactics (like user approval).
        };
    }
    /**
     * Provide the `platformioIDETerminal` service.
     */
    static providePlatformioIDETerminalService() {
        return {
            run: (commands) => {
                return this.runCommands(commands);
            },
            open: () => {
                return this.openTerminal();
            },
            // This is of limited utility because the implementation details of these
            // views vary from those of the original package. Consumer beware.
            getTerminalViews: () => {
                return Array.from(this.terminals);
            },
            // Best evidence is that this method was thought to be needed to copy
            // environment variables from one environment to another… when, in fact,
            // they were executing in the same environment. Hence this is a stub.
            updateProcessEnv: (_vars) => {
                // No-op.
            }
        };
    }
    static consumeTreeView(service) {
        treeViewService.setTreeViewService(service);
        return new atom$1.Disposable(() => treeViewService.setTreeViewService(undefined));
    }
}
Terminal.previousFocus = null;
Terminal.config = config.getConfigSchema();
Terminal.activated = false;

module.exports = Terminal;
//# sourceMappingURL=terminal.js.map
