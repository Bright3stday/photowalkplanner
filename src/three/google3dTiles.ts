import * as THREE from 'three';
import { DEG2RAD } from '../utils/geo.ts';

export class Google3DTilesController {
  readonly root: THREE.Group;
  private tilesRenderer: any = null;
  private activeKey = '';
  private originLat = 0;
  private originLng = 0;
  private onErrorCallback?: (msg: string) => void;

  constructor(onError?: (msg: string) => void) {
    this.root = new THREE.Group();
    this.root.name = 'google-3d-tiles';
    this.onErrorCallback = onError;
  }

  async enable(
    apiKey: string,
    originLat: number,
    originLng: number,
    camera: THREE.Camera,
    renderer: THREE.WebGLRenderer,
  ) {
    const cleanKey = apiKey.trim();
    if (!cleanKey) return;

    const sameOrigin =
      Math.abs(this.originLat - originLat) < 1e-5 &&
      Math.abs(this.originLng - originLng) < 1e-5;
    if (this.tilesRenderer && this.activeKey === cleanKey && sameOrigin) {
      this.tilesRenderer.setCamera(camera);
      this.tilesRenderer.setResolutionFromRenderer(camera, renderer);
      return;
    }

    this.dispose();
    this.activeKey = cleanKey;
    this.originLat = originLat;
    this.originLng = originLng;

    try {
      const [{ TilesRenderer }, plugins, { DRACOLoader }] = await Promise.all([
        import('3d-tiles-renderer'),
        import('3d-tiles-renderer/plugins'),
        import('three/examples/jsm/loaders/DRACOLoader.js'),
      ]);

      const {
        GoogleCloudAuthPlugin,
        ReorientationPlugin,
        GLTFExtensionsPlugin,
      } = plugins;

      const dracoLoader = new DRACOLoader();
      dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');

      const tiles = new TilesRenderer();
      tiles.registerPlugin(
        new GoogleCloudAuthPlugin({
          apiToken: cleanKey,
          autoRefreshToken: true,
        }),
      );
      tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader }));
      // ReorientationPlugin takes lat and lon in RADIANS
      tiles.registerPlugin(
        new ReorientationPlugin({
          lat: originLat * DEG2RAD,
          lon: originLng * DEG2RAD,
          height: 0,
          recenter: true,
        }),
      );

      tiles.addEventListener('load-model', (e: any) => {
        if (e?.scene) {
          e.scene.traverse((obj: THREE.Object3D) => {
            if (obj instanceof THREE.Mesh) {
              obj.castShadow = true;
              obj.receiveShadow = true;
            }
          });
        }
      });

      tiles.addEventListener('load-error', (e: any) => {
        const msg = e?.error?.message ?? 'Failed to load Google Photorealistic 3D Tiles';
        this.onErrorCallback?.(msg);
      });

      tiles.setCamera(camera);
      tiles.setResolutionFromRenderer(camera, renderer);
      this.tilesRenderer = tiles;
      this.root.add(tiles.group);
    } catch (err) {
      this.onErrorCallback?.((err as Error).message || 'Could not initialize Google 3D Tiles');
    }
  }

  update(camera: THREE.Camera, renderer: THREE.WebGLRenderer) {
    if (!this.tilesRenderer) return;
    this.tilesRenderer.setCamera(camera);
    this.tilesRenderer.setResolutionFromRenderer(camera, renderer);
    this.tilesRenderer.update();
  }

  dispose() {
    if (this.tilesRenderer) {
      try {
        this.root.remove(this.tilesRenderer.group);
        this.tilesRenderer.dispose();
      } catch {
        // ignore disposal errors on partially loaded renderer
      }
      this.tilesRenderer = null;
    }
    this.activeKey = '';
  }
}
