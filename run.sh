chmod +x ./build_web.sh
./build_web.sh
cd dist
python3 -m http.server 8080