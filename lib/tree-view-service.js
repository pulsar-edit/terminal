'use strict';

let treeViewService;
function setTreeViewService(service) {
    treeViewService = service;
}
/**
 * Attempts to reveal a path in the tree view.
 *
 * Returns a promise that resolves to `true` only if the path was revealed. It
 * never rejects, so callers can treat `false` as the signal to fall back to
 * something else.
 */
async function revealInTreeView(targetPath) {
    if (!treeViewService)
        return false;
    try {
        // We omit `focus` so that the user's `tree-view.focusOnReveal` setting
        // applies.
        return await treeViewService.revealPath(targetPath);
    }
    catch (error) {
        console.warn('[terminal] Could not reveal path in tree view:', targetPath, error);
        return false;
    }
}

exports.revealInTreeView = revealInTreeView;
exports.setTreeViewService = setTreeViewService;
//# sourceMappingURL=tree-view-service.js.map
