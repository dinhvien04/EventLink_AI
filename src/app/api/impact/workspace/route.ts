import { eraseWorkspaceRequest } from "../../../../server/db/session.ts";
export const dynamic="force-dynamic";
export async function DELETE(req:Request){
 return eraseWorkspaceRequest(req);
}
