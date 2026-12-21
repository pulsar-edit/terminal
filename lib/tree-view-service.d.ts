export type TreeViewService = {
    revealPath(targetPath: string, options?: {
        focus?: boolean;
    }): Promise<boolean>;
};
export declare function setTreeViewService(service: TreeViewService | undefined): void;
/**
 * Attempts to reveal a path in the tree view.
 *
 * Returns a promise that resolves to `true` only if the path was revealed. It
 * never rejects, so callers can treat `false` as the signal to fall back to
 * something else.
 */
export declare function revealInTreeView(targetPath: string): Promise<boolean>;
