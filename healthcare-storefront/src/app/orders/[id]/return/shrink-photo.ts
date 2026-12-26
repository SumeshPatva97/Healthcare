const LONGEST_SIDE = 2000;

/** Makes a phone photo small enough to send. Drawing it again also removes the place where it was taken. */
export async function shrinkPhoto(file: File): Promise<File> {
  try {
    const picture = await createImageBitmap(file);
    const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(picture.width * scale);
    canvas.height = Math.round(picture.height * scale);
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    picture.close();
    const small = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return small ? new File([small], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch {
    // A kind of file this browser cannot draw. The API says whether it can be used.
    return file;
  }
}
