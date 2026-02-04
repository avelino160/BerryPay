import { supabase } from "../../supabase";
import { Response } from "express";
import { randomUUID } from "crypto";

export class ObjectNotFoundError extends Error {
  constructor() {
    super("Object not found");
    this.name = "ObjectNotFoundError";
    Object.setPrototypeOf(this, ObjectNotFoundError.prototype);
  }
}

export class ObjectStorageService {
  private bucketName = "uploads"; // Certifique-se de que este bucket existe no Supabase

  constructor() {}

  async searchPublicObject(filePath: string): Promise<any> {
    const { data } = supabase.storage.from(this.bucketName).getPublicUrl(filePath);
    if (data?.publicUrl) {
        return { publicUrl: data.publicUrl };
    }
    return null;
  }

  async downloadObject(fileInfo: any, res: Response) {
    try {
      const response = await fetch(fileInfo.publicUrl);
      if (!response.ok) throw new Error("Falha ao buscar arquivo");
      
      const buffer = await response.arrayBuffer();
      res.set("Content-Type", response.headers.get("Content-Type") || "application/octet-stream");
      res.send(Buffer.from(buffer));
    } catch (error) {
      console.error("Erro no download:", error);
      res.status(500).json({ error: "Erro ao baixar arquivo" });
    }
  }

  async getObjectEntityUploadURL(name: string): Promise<string> {
    const objectId = randomUUID();
    const filePath = `public/${objectId}-${name}`;
    return filePath;
  }

  async getObjectEntityFile(objectPath: string) {
    return await this.searchPublicObject(objectPath);
  }

  normalizeObjectEntityPath(path: string) {
    return path.startsWith("/") ? path : `/${path}`;
  }

  async uploadBuffer(path: string, buffer: Buffer, contentType: string) {
    const { data, error } = await supabase.storage
      .from(this.bucketName)
      .upload(path, buffer, {
        contentType,
        upsert: true
      });
    
    if (error) throw error;
    return data;
  }
}

