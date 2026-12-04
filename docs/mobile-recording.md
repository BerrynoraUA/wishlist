# Record Wishlane at 60 fps

## Choose a device in T3 Code

For iPhone footage, pick **Simlock on this Mac** and select `iPhone 18 Pro`. For Android footage, pick **This machine**. Select `Pixel_10_Pro_XL_Full` for portrait footage or `Pixel_10_Pro_Fold_Full` for foldable footage. Run one recording device at a time.

For routine testing, open a slim device through Simlock and reuse the lease for the thread. Pass the host and device IDs from `device_list` to `device_open`. When finished, call `device_close` with `shutdown: true`.

On the tested Mac, Simlock limits iOS and Android to four running devices in total. In `~/.simlock/config.json`, the settings are `capacity.config.limits.maxRunning: 4`, `idle.shutdownAfterMs: 60000`, and `warmPool.enabled: false`. Use `ios.defaultMode: "slim"` and a slim Android AVD for routine work. Under `android.emulator`, set `cores: 2`, `headless: true`, `audio: false`, and `bootAnimation: false`. The four-device limit applies to Simlock leases. Android ad capture runs through **This machine**.

## Configure the Android recording profiles

Shut down the selected AVD. Back up `~/.android/avd/<profile>.avd/config.ini` and update these keys before reopening the device in T3 Code.

| Key                           | `Pixel_10_Pro_XL_Full` | `Pixel_10_Pro_Fold_Full` |
| ----------------------------- | ---------------------- | ------------------------ |
| `hw.cpu.ncore`                | `4`                    | `4`                      |
| `hw.lcd.width`                | `720`                  | `1038`                   |
| `hw.lcd.height`               | `1600`                 | `1076`                   |
| `hw.lcd.density`              | `260`                  | `195`                    |
| `hw.lcd.vsync`                | `120`                  | `120`                    |
| `hw.displayRegion.0.1.width`  |                        | `540`                    |
| `hw.displayRegion.0.1.height` |                        | `1182`                   |
| `hw.sensor.hinge.areas`       |                        | `519-0-0-1076`           |

The smaller displays reduce the pixel count that SwiftShader has to render. Set the Fold's cover dimensions and hinge area together so the folded and unfolded layouts keep their proportions.

## Capture and check the clip

Install a Wishlane build, then use the device-bound `agent-device` command that `device_open` returns. Open Wishlane before recording.

```sh
agent-device open com.berrynora.wishlane
agent-device record start take.mp4 --scope device --hide-touches
# Perform the take.
agent-device record stop
```

The iPhone touch overlay limits exports to 30 fps. Use `--hide-touches` to keep the raw capture on both platforms. On Android, you can add `--quality high` to raise the recording bitrate.

Read the presentation timestamps from the exported video.

```sh
ffprobe -v error -select_streams v:0 -show_frames \
  -show_entries frame=best_effort_timestamp_time -of csv=p=0 take.mp4
```

Check consecutive timestamps during visible motion. At 60 fps they are about 0.0167 seconds apart. Look for gaps over 0.025 seconds. Raw captures can use variable frame rates, so pauses and still screens can lower the whole-clip average. Recheck each final take if frame pacing matters.
