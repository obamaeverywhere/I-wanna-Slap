# Photo pipeline: today and the production plan

## What ships today: photo-assisted colours (on-device only)

Code: `apps/web/src/photo/` (`PhotoAssist.tsx`, `imageLoader.ts`, `colorSampling.ts`), opened from the creator's **Photo colours** button.

The UI tells the player: *"Your photo never leaves this device. We use it only to suggest colours — a true 3D likeness needs a custom modelled character."*

### Flow
1. The player picks 1–3 photos (file picker or drag and drop).
2. Each file is validated before any pixels are decoded:
   - The MIME type must be `image/jpeg`, `image/png` or `image/webp`, **and** the file's magic bytes must match that type. Renamed or spoofed files are rejected.
   - The file must be 1 byte to 10 MB.
   - Width and height are read from the file header (PNG IHDR, WebP VP8/VP8L/VP8X, JPEG SOFn). Images over 8192 px on a side or 40 MP are rejected before decoding, so a small "decompression bomb" costs nothing.
3. The file is decoded with `createImageBitmap(file)`. If that API is missing, the fallback is an `<img>` with an object URL that is revoked in `finally`. The image is drawn into an in-memory canvas whose longest side is at most 1024 px. The full-resolution bitmap is `close()`d straight away.
4. The player taps or clicks points on the photo to sample **skin**, **hair** and **eye** colour:
   - A magnifier (8× loupe) shows the exact patch being sampled.
   - Each sample averages the patch after dropping the brightest and darkest 20% of pixels (highlights, shadows, stray hairs). Patch radius depends on the target: skin 5 px, hair 3 px, eyes 1 px.
   - Keyboard path: arrow keys move the picker (Shift moves further) and Enter samples.
   - **Auto-detect skin tone** classifies pixels with an RGB + YCbCr skin rule, weights them towards the centre of the image and averages the middle luminance band. When it found little skin, it says the result is low confidence.
5. **Apply** writes only the hex colours (`skinTone`, `hairColor`, `eyeColor`) into the creator draft. The player still has to press **Save & back** to keep them.

### Privacy guarantees (enforced in code)
- **Nothing is uploaded.** The photo module contains no network code. During development a headless-browser run of the whole flow recorded every network request and saw none leave the dev server (only lazily loaded app modules).
- **Nothing about the photo is persisted.** Only the sanitized appearance (a few hex colours and enums) reaches `localStorage` (`iwannaslap.player`). The same headless run confirmed the stored value contains no image data.
- **Short lifetime.** Working canvases are zeroed (`width = height = 0`) and their `ImageData` cache is cleared when a photo is removed or the dialog closes. Closing happens on Apply, Cancel, Esc, a click on the backdrop, or leaving the creator. File inputs are reset so the `File` objects are released, and object URLs (fallback path) are revoked as soon as decoding finishes.
- No file names are shown or stored; photos are labelled "Photo 1..3".

## Future production pipeline: a stylised 3D likeness

The goal is a cartoon fighter that *resembles* the player, in the game's art style, built from reference photos. It is not a photoreal scan.

```
multi-photo reference ──► stylised model (artist and/or AI-assisted) ──► standard rig + blend shapes ──► optimised GLB ──► GltfCharacter
   (consented upload)        (review queue)                                (this project's bone names)       (CDN, per-player URL)
```

1. **Reference capture.** Three to five photos: front, both three-quarter views, and optionally a profile and a full-body shot. The capture UI shows framing guides and lighting tips. Upload happens only after explicit consent (see below).
2. **Stylisation.** An artist works from the references, optionally helped by an AI tool that proposes a base mesh and colour palette. The output must follow the game's style guide: big head, oversized slap hands, simple readable shapes. There is a hard check that the result is a cartoon, not a photoreal face.
3. **Rigging to this project's skeleton.** The model is skinned to a humanoid skeleton that uses exactly the bone names in `apps/web/src/scene/characters/rig.ts`: `Hips, Spine, Chest, Neck, Head, Left/RightArm, Left/RightForeArm, Left/RightHand, Left/RightUpLeg, Left/RightLeg, Left/RightFoot`. The existing animation code then drives it without changes.
4. **Facial blend shapes.** The procedural face "bones" become morph targets. Names stay 1:1 so the `Expression` enum keeps working:
   - `MouthSmile`, `MouthFrown`, `MouthOpen` become morph targets.
   - Blinks use `LeftEye`/`RightEye` scale.y, which becomes `EyeBlinkLeft/Right`.
   - `LeftBrow`/`RightBrow` offsets become `BrowUp/Down Left/Right`.
   - `LeftLook`/`RightLook` become eye bones or `EyeLook*` morphs.
5. **Optimisation.** Export one GLB per character:
   - Budget ≤ 15k triangles and 1–2 materials.
   - Textures are KTX2/Basis (≤ 1024² atlas); meshes are Meshopt- or Draco-compressed.
   - Target ≤ 1.5 MB.
   - CI validation checks bone names, morph names, scale (≈ 1.9 m tall in this project's units), +Z facing and the triangle budget.
6. **Delivery.** `CharacterAppearance` gains an optional `modelUrl` field (validated by `sanitizeAppearance` against an allowlisted asset origin and content hash). The colour and outfit fields stay as the fallback and for low-quality mode.

### Privacy rules for the production pipeline
- **Consent.** A separate, explicit opt-in screen comes before any upload. It explains what is sent, who sees it (named artists or the processing vendor), what it is for, and how long it is kept. Children's accounts need a parent's consent, or the feature is disabled for them.
- **Minimisation.** Strip EXIF and location before upload. Crop to head and shoulders on-device. Never use the photos for anything except building this player's character. No training on them without a separate opt-in.
- **Retention.** Reference photos are deleted automatically once the model is approved, and at most 30 days after upload. Only the stylised GLB is kept.
- **Deletion.** "Delete my character and photos" in settings removes the photos, the GLB and its CDN copies within 7 days, and confirms by email or in-app. The local equivalent today is `clearPlayerAppearance()` in `creator/storage.ts`.
- **Security.** Encrypted in transit and at rest, access-logged artist access, signed short-lived upload URLs, and no public listing of reference photos.
- **Abuse.** Models of other people (celebrities, private individuals) are refused at review. Players can report a likeness of themselves.

## How a `GltfCharacter` implements the same contract

`ProceduralCharacter` and a future `GltfCharacter` both take `CharacterProps` (`scene/characters/types.ts`): `appearance`, `position`, `facing`, `expression`, `phaseOffset`, `fighterIndex`.

```tsx
export function GltfCharacter(props: CharacterProps) {
  const { scene } = useGLTF(props.appearance.modelUrl!)           // cached per URL
  const model = useMemo(() => SkeletonUtils.clone(scene), [scene]) // one instance per fighter
  const refs = useMemo(createRigRefs, [])
  // Map rig names to the skinned skeleton's bones (same names, so it is a lookup).
  useLayoutEffect(() => bindBonesByName(model, refs), [model, refs])
  // Expressions: a small adapter turns the animator's face-"bone" writes (eye scale.y,
  // brow offsets, mouth visibility) into morphTargetInfluences on the head mesh.
  // Integration plumbing: the SAME useFrame block as ProceduralCharacter (match view → root
  // position/yaw, then animator.update(bones, …)).
  return <primitive object={model} position={props.position} rotation-y={props.facing} />
}
```

- **Bones.** Because the names match `BONE_NAMES`, `resolveBones` works unchanged. Facial bones that a GLB doesn't have are created as invisible proxy groups whose transforms the adapter converts into morph weights each frame.
- **Appearance options.** Recolouring still works if the GLB uses named materials (`Skin`, `Hair`, `Top`, `Bottom`, `Shoe`, `Accent`, `Iris`). Accessories can stay procedural and be parented to the `Head`/`ForeArm` bones, reusing `scene/characters/parts/*`.
- **Fallback.** If the GLB fails to load or `quality === 'low'`, render `ProceduralCharacter` with the same `appearance`. The colour fields are always present and valid.
- **Server.** The server keeps validating with `sanitizeAppearance`. It never fetches or processes images, and only accepts `modelUrl` values that point at the asset origin with a known hash.
