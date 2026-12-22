#!/bin/sh
# Twenty seconds of ffmpeg's test picture and a tone, in the codecs a library has:  media.sh <folder>
set -e
mkdir -p "$1" && cd "$1"
film() {
  out=$1; shift
  [ -e "$out" ] || ffmpeg -nostdin -v error -y -f lavfi -i testsrc2=size=1280x720:rate=24:duration=20 -f lavfi -i sine=frequency=440:duration=20 "$@" -movflags +faststart "$out" 2>/dev/null
}
h264="-c:v libx264 -preset veryfast -pix_fmt yuv420p"
pq="-color_primaries bt2020 -color_trc smpte2084 -colorspace bt2020nc"
film h264-aac.mp4 $h264 -c:a aac
film h264-aac51.mp4 $h264 -c:a aac -ac 6
film h264-ac3.mp4 $h264 -c:a ac3
film h264-eac3.mp4 $h264 -c:a eac3
film h264-flac.mp4 $h264 -c:a flac -strict -2
film hevc-aac.mp4 -c:v libx265 -preset veryfast -x265-params log-level=error -pix_fmt yuv420p -tag:v hvc1 -c:a aac
film hevc-hdr10-aac.mp4 -c:v libx265 -preset veryfast -x265-params log-level=error:hdr10=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:max-cll=1000,400 -pix_fmt yuv420p10le $pq -tag:v hvc1 -c:a aac
film av1-aac.mp4 -c:v libsvtav1 -preset 10 -pix_fmt yuv420p -c:a aac
film av1-hdr10-aac.mp4 -c:v libsvtav1 -preset 10 -pix_fmt yuv420p10le $pq -c:a aac
[ -e vp9-opus.webm ] || ffmpeg -nostdin -v error -y -f lavfi -i testsrc2=size=1280x720:rate=24:duration=20 -f lavfi -i sine=frequency=440:duration=20 -c:v libvpx-vp9 -deadline realtime -cpu-used 8 -pix_fmt yuv420p -c:a libopus vp9-opus.webm
for name in h264-aac av1-aac hevc-hdr10-aac h264-eac3; do
  [ -d "hls-$name" ] && continue
  mkdir "hls-$name"
  case $name in hevc*) tag="-tag:v hvc1" ;; *) tag= ;; esac
  ffmpeg -nostdin -v error -y -i "$name.mp4" -c copy $tag -f hls -hls_time 4 -hls_playlist_type vod -hls_segment_type fmp4 "hls-$name/index.m3u8"
done
