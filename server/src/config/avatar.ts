import { v2 as cloudinary } from "cloudinary";
import { env } from "../env.js";
import { AppError } from "../errors/app.errors.js";

let configured = false;

function ensureCloudinaryConfigured(): void {
  if (
    !env.CLOUDINARY_CLOUD_NAME?.trim() ||
    !env.CLOUDINARY_API_KEY?.trim() ||
    !env.CLOUDINARY_API_SECRET?.trim()
  ) {
    throw new AppError(
      "Avatar upload service is not configured",
      503,
      "SERVICE_UNAVAILABLE"
    );
  }
  if (!configured) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
    });
    configured = true;
  }
}

export const uploadAvatar = async (filePath: string) => {
  ensureCloudinaryConfigured();
  const result = await cloudinary.uploader.upload(filePath, {
    resource_type: "image",
    folder: "avatars",
  });

  return {
    url: result.secure_url,
    publicId: result.public_id,
  };
};

export const deleteAvatar = async (publicId: string) => {
  ensureCloudinaryConfigured();
  await cloudinary.uploader.destroy(publicId);
};