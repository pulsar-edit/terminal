// The subset of the `tree-view` service (v1.1.0) that we use.
export type TreeViewService = {
  // Resolves to `false` if the path is outside the project or has no visible
  // entry in the tree view.
  revealPath (targetPath: string, options?: { focus?: boolean }): Promise<boolean>;
};

let treeViewService: TreeViewService | undefined;

export function setTreeViewService (service: TreeViewService | undefined) {
  treeViewService = service;
}

/**
 * Attempts to reveal a path in the tree view.
 *
 * Returns a promise that resolves to `true` only if the path was revealed. It
 * never rejects, so callers can treat `false` as the signal to fall back to
 * something else.
 */
export async function revealInTreeView (targetPath: string): Promise<boolean> {
  if (!treeViewService) return false;
  try {
    // We omit `focus` so that the user's `tree-view.focusOnReveal` setting
    // applies.
    return await treeViewService.revealPath(targetPath);
  } catch (error) {
    console.warn('[terminal] Could not reveal path in tree view:', targetPath, error);
    return false;
  }
}
