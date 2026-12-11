// Document upload to Supabase Storage (bucket "documents", private).
// Files are stored under <user-id>/<timestamp>-<file-name> so one user
// can never address another user's path. The bucket must be created in
// the Supabase dashboard first (Storage > New bucket "documents",
// private); if it does not exist this route returns an honest error
// instead of pretending the file was stored.
import { NextResponse } from "next/server";
import {
  createServiceSupabaseClient,
  getServerUser,
} from "../../../../lib/supabase-server";

const MAX_BYTES = 25 * 1024 * 1024;

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "file";
}

export async function POST(req: Request) {
  const user = await getServerUser();
  if (!user) {
    return NextResponse.json(
      { error: "Sign in first — uploads need an account." },
      { status: 401 }
    );
  }
  const service = createServiceSupabaseClient();
  if (!service) {
    return NextResponse.json(
      { error: "Supabase is not configured for server uploads." },
      { status: 503 }
    );
  }
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file was uploaded." }, { status: 400 });
  }
  if (file.size === 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: `File must be non-empty and at most 25 MB (this one is ${(file.size / 1024 / 1024).toFixed(2)} MB).` },
      { status: 400 }
    );
  }
  const path = `${user.id}/${Date.now()}-${safeName(file.name)}`;
  const { error: uploadError } = await service.storage
    .from("documents")
    .upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (uploadError) {
    return NextResponse.json(
      {
        error: `Supabase Storage upload failed: ${uploadError.message}. If the bucket is missing, create a private bucket named "documents" in the Supabase dashboard (Storage).`,
      },
      { status: 502 }
    );
  }
  await service.from("documents").insert({
    user_id: user.id,
    name: file.name,
    type: file.name.split(".").pop() ?? "",
    size_bytes: file.size,
    status: "uploaded",
    storage_path: path,
  });
  return NextResponse.json({ storagePath: path });
}
