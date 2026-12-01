import { Component, Suspense, useEffect, useState, type ReactNode } from "react";
import { Canvas } from "@react-three/fiber";
import { Bounds, Center, ContactShadows, Environment, OrbitControls, useGLTF } from "@react-three/drei";
import { Box } from "lucide-react";

/** A missing or broken .glb hides the 3D view instead of taking the product dialog down; the photos remain. */
class ModelBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Model({ src }: { src: string }) {
  // drei's useGLTF decodes Draco (and Meshopt) compressed .glb files.
  const { scene } = useGLTF(src, true, true);
  return (
    <Center>
      <primitive object={scene} />
    </Center>
  );
}

/** Android opens Google Scene Viewer with the same .glb; iOS Quick Look would need a .usdz, which products do not have. */
function sceneViewerUrl(src: string, title: string) {
  const file = new URL(src, location.href).href;
  return (
    "intent://arvr.google.com/scene-viewer/1.0?file=" +
    encodeURIComponent(file) +
    "&mode=ar_preferred&title=" +
    encodeURIComponent(title) +
    "#Intent;scheme=https;package=com.google.ar.core;action=android.intent.action.VIEW;S.browser_fallback_url=" +
    encodeURIComponent(location.href) +
    ";end;"
  );
}

/** Drag to rotate, pinch or scroll to zoom; auto-rotates unless reduced motion is requested. Poster shows until it loads. */
export default function ProductModel(props: { src: string; name: string; poster?: string }) {
  return (
    <ModelBoundary>
      <ProductModelView {...props} />
    </ModelBoundary>
  );
}

function ProductModelView({ src, name, poster }: { src: string; name: string; poster?: string }) {
  const [reduced, setReduced] = useState(false);
  const [android, setAndroid] = useState(false);
  useEffect(() => {
    setReduced(matchMedia("(prefers-reduced-motion: reduce)").matches);
    setAndroid(/Android/i.test(navigator.userAgent));
  }, []);
  return (
    <figure className="productModel">
      <div className="productModel-stage" role="img" aria-label={"3D model of " + name + ". Drag to rotate, pinch to zoom."}>
        {poster && <img className="productModel-poster" src={poster} alt="" aria-hidden="true" />}
        <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0.6, 3], fov: 40 }} frameloop={reduced ? "demand" : "always"}>
          <Suspense fallback={null}>
            <Bounds fit clip observe margin={1.2}>
              <Model src={src} />
            </Bounds>
            <ContactShadows position={[0, -0.8, 0]} opacity={0.5} blur={2.4} scale={6} />
            <Environment preset="city" />
          </Suspense>
          <OrbitControls makeDefault autoRotate={!reduced} autoRotateSpeed={1.2} enablePan={false} />
        </Canvas>
      </div>
      <figcaption>
        <Box size={16} aria-hidden="true" /> 3D view
        {android && (
          <a className="productModel-ar" href={sceneViewerUrl(src, name)}>
            View in your room
          </a>
        )}
      </figcaption>
    </figure>
  );
}
