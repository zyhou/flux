import { useMutation } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { toast } from "sonner";
import { api, type Site } from "./api";
import { actionMutation } from "./queries";

let undoToast: string | number | undefined;

/** Deletes sites, then offers to bring them back. */
export function useRemoveSites() {
  const action = useMutation(actionMutation("page"));
  const navigate = useNavigate();
  const { siteId } = useParams({ strict: false });

  // Stays until undone or closed; a later deletion replaces it.
  const offerUndo = (targets: Site[]) => {
    toast.dismiss(undoToast);
    const id = toast(targets.length === 1 ? `${targets[0]?.title} deleted` : `${targets.length} sites deleted`, {
      duration: Infinity,
      closeButton: true,
      action: {
        label: "Undo",
        onClick: (event) => {
          // Keep the toast until the sites are back, so that a failure can be retried.
          event.preventDefault();
          action.mutate(async () => {
            await Promise.all(targets.map((s) => api.restore(s.id)));
            toast.dismiss(id);
          });
        },
      },
    });
    undoToast = id;
  };

  return (targets: Site[]) =>
    action.mutate(async () => {
      await Promise.all(targets.map((s) => api.remove(s.id)));
      offerUndo(targets);
      if (targets.some((s) => s.id === siteId)) void navigate({ to: "/" });
    });
}
