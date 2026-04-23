#include <cstdlib>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

#include <GLFW/glfw3.h>
#include <imgui.h>
#include <imgui_impl_glfw.h>
#include <imgui_impl_opengl3.h>
#ifdef __EMSCRIPTEN__
#include <GLES3/gl3.h>
#include <emscripten/emscripten.h>
#else
#include <OpenGL/gl3.h>
#endif

namespace {

constexpr int kInitialWidth = 1280;
constexpr int kInitialHeight = 720;

#ifdef __EMSCRIPTEN__
const char *kVertexPreamble = "#version 300 es\nprecision highp float;\n";
const char *kFragmentPreamble = "#version 300 es\nprecision highp float;\n";
#else
const char *kVertexPreamble = "#version 330 core\n";
const char *kFragmentPreamble = "#version 330 core\n";
#endif

std::string readTextFile(const std::vector<std::string> &paths) {
  for (const std::string &path : paths) {
    std::ifstream file(path);
    if (!file) {
      continue;
    }

    std::ostringstream ss;
    ss << file.rdbuf();
    return ss.str();
  }

  return {};
}

GLuint compileShader(GLenum type, const char *preamble, const char *body) {
  GLuint shader = glCreateShader(type);
  const char *sources[] = {preamble, body};
  glShaderSource(shader, 2, sources, nullptr);
  glCompileShader(shader);

  GLint ok = 0;
  glGetShaderiv(shader, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    GLint logLen = 0;
    glGetShaderiv(shader, GL_INFO_LOG_LENGTH, &logLen);
    std::string log(logLen, '\0');
    glGetShaderInfoLog(shader, logLen, nullptr, log.data());
    std::cerr << "Shader compilation error:\n" << log << '\n';
    glDeleteShader(shader);
    return 0;
  }

  return shader;
}

GLuint createProgram() {
  const std::string vertexBody = readTextFile({
      "src/shaders/fullscreen_triangle.vert",
      "../src/shaders/fullscreen_triangle.vert",
      "shaders/fullscreen_triangle.vert",
      "/shaders/fullscreen_triangle.vert",
  });
  const std::string fragmentBody = readTextFile({
      "src/shaders/raymarch.frag",
      "../src/shaders/raymarch.frag",
      "shaders/raymarch.frag",
      "/shaders/raymarch.frag",
  });

  if (vertexBody.empty() || fragmentBody.empty()) {
    std::cerr << "Unable to load shader files.\n";
    return 0;
  }

  GLuint vs =
      compileShader(GL_VERTEX_SHADER, kVertexPreamble, vertexBody.c_str());
  GLuint fs = compileShader(GL_FRAGMENT_SHADER, kFragmentPreamble,
                            fragmentBody.c_str());
  if (!vs || !fs) {
    return 0;
  }

  GLuint program = glCreateProgram();
  glAttachShader(program, vs);
  glAttachShader(program, fs);
  glLinkProgram(program);

  glDeleteShader(vs);
  glDeleteShader(fs);

  GLint ok = 0;
  glGetProgramiv(program, GL_LINK_STATUS, &ok);
  if (!ok) {
    GLint logLen = 0;
    glGetProgramiv(program, GL_INFO_LOG_LENGTH, &logLen);
    std::string log(logLen, '\0');
    glGetProgramInfoLog(program, logLen, nullptr, log.data());
    std::cerr << "Program link error:\n" << log << '\n';
    glDeleteProgram(program);
    return 0;
  }

  return program;
}

struct App {
  GLFWwindow *window = nullptr;
  GLuint program = 0;
  GLuint vao = 0;
  GLint uResolution = -1;
  GLint uTime = -1;
  GLint uSphereRadius = -1;
  GLint uSphereHeight = -1;
  GLint uSphereSpin = -1;
  GLint uLightPos = -1;
  GLint uBaseColor = -1;
  GLint uFloorColor = -1;
  GLint uMaxSteps = -1;
  GLint uHitEpsilon = -1;
  GLint uMaxDistance = -1;
  GLint uMinDistance = -1;
  GLint uFogDensity = -1;
  GLint uCameraZoom = -1;
  GLint uUnionSmoothK = -1;
  GLint uGridSpacing = -1;
  double startTime = 0.0;

  float sphereRadius = 0.6f;
  float sphereHeight = 0.35f;
  float sphereSpin = 0.35f;
  float lightPos[3] = {2.0f, 3.0f, 2.0f};
  float sphereColor[3] = {0.15f, 0.38f, 0.78f};
  float floorColor[3] = {0.14f, 0.14f, 0.16f};
  int maxSteps = 128;
  float hitEpsilon = 0.0007f;
  float maxDistance = 60.0f;
  float minDistance = 2.f;
  float fogDensity = 0.0f;
  float cameraZoom = 1.2f;
  float unionSmoothK = 0.3f;
  float gridSpacing = 1.5f;

  std::string shaderStatus = "Ready";
};

void cacheUniformLocations(App *app) {
  app->uResolution = glGetUniformLocation(app->program, "uResolution");
  app->uTime = glGetUniformLocation(app->program, "uTime");
  app->uSphereRadius = glGetUniformLocation(app->program, "uSphereRadius");
  app->uSphereHeight = glGetUniformLocation(app->program, "uSphereHeight");
  app->uSphereSpin = glGetUniformLocation(app->program, "uSphereSpin");
  app->uLightPos = glGetUniformLocation(app->program, "uLightPos");
  app->uBaseColor = glGetUniformLocation(app->program, "uBaseColor");
  app->uFloorColor = glGetUniformLocation(app->program, "uFloorColor");
  app->uMaxSteps = glGetUniformLocation(app->program, "uMaxSteps");
  app->uHitEpsilon = glGetUniformLocation(app->program, "uHitEpsilon");
  app->uMaxDistance = glGetUniformLocation(app->program, "uMaxDistance");
  app->uMinDistance = glGetUniformLocation(app->program, "uMinDistance");
  app->uFogDensity = glGetUniformLocation(app->program, "uFogDensity");
  app->uCameraZoom = glGetUniformLocation(app->program, "uCameraZoom");
  app->uUnionSmoothK = glGetUniformLocation(app->program, "uUnionSmoothK");
  app->uGridSpacing = glGetUniformLocation(app->program, "uGridSpacing");
}

bool reloadShaders(App *app) {
  GLuint newProgram = createProgram();
  if (!newProgram) {
    app->shaderStatus = "Reload failed: check terminal shader errors";
    return false;
  }

  glDeleteProgram(app->program);
  app->program = newProgram;
  cacheUniformLocations(app);
  app->shaderStatus = "Reload success";
  return true;
};

void renderFrame(void *userData) {
  auto *app = static_cast<App *>(userData);

  int w = 0;
  int h = 0;
  glfwGetFramebufferSize(app->window, &w, &h);
  glViewport(0, 0, w, h);

  ImGui_ImplOpenGL3_NewFrame();
  ImGui_ImplGlfw_NewFrame();
  ImGui::NewFrame();

  ImGui::Begin("RayMarcher Controls");
  ImGui::SliderFloat("Sphere Radius", &app->sphereRadius, 0.1f, 1.5f);
  ImGui::SliderFloat("Sphere Height", &app->sphereHeight, -0.5f, 1.5f);
  ImGui::SliderFloat("Sphere Spin", &app->sphereSpin, -2.5f, 2.5f);
  ImGui::SliderFloat3("Light Position", app->lightPos, -6.0f, 6.0f);
  ImGui::ColorEdit3("Sphere Color", app->sphereColor);
  ImGui::ColorEdit3("Floor Color", app->floorColor);
  ImGui::SliderInt("Max Steps", &app->maxSteps, 8, 256);
  ImGui::SliderFloat("Hit Epsilon", &app->hitEpsilon, 0.0001f, 0.01f, "%.4f");
  ImGui::SliderFloat("Max Distance", &app->maxDistance, 5.0f, 120.0f);
  ImGui::SliderFloat("Min Distance", &app->minDistance, 0.01f, 10.f, "%.4f");
  ImGui::SliderFloat("Fog Density", &app->fogDensity, 0.001f, 0.08f, "%.4f");
  ImGui::SliderFloat("Camera Zoom", &app->cameraZoom, 0.6f, 2.5f);
  ImGui::SliderFloat("Union Smooth K", &app->unionSmoothK, 0.01f, 1.0f, "%.3f");
  ImGui::SliderFloat("Grid Spacing", &app->gridSpacing, 0.f, 10.f, "%.2f");
  if (ImGui::Button("Reload Shaders")) {
    reloadShaders(app);
  }
  ImGui::SameLine();
  ImGui::TextUnformatted(app->shaderStatus.c_str());
  ImGui::Separator();
  ImGui::Text("Resolution: %d x %d", w, h);
  ImGui::Text("Time: %.2f", glfwGetTime() - app->startTime);
  ImGui::Text("FPS: %.1f", ImGui::GetIO().Framerate);
  ImGui::End();

  glUseProgram(app->program);
  glUniform2f(app->uResolution, static_cast<float>(w), static_cast<float>(h));
  float t = static_cast<float>(glfwGetTime() - app->startTime);
  glUniform1f(app->uTime, t);
  glUniform1f(app->uSphereRadius, app->sphereRadius);
  glUniform1f(app->uSphereHeight, app->sphereHeight);
  glUniform1f(app->uSphereSpin, app->sphereSpin);
  glUniform3f(app->uLightPos, app->lightPos[0], app->lightPos[1],
              app->lightPos[2]);
  glUniform3f(app->uBaseColor, app->sphereColor[0], app->sphereColor[1],
              app->sphereColor[2]);
  glUniform3f(app->uFloorColor, app->floorColor[0], app->floorColor[1],
              app->floorColor[2]);
  glUniform1i(app->uMaxSteps, app->maxSteps);
  glUniform1f(app->uHitEpsilon, app->hitEpsilon);
  glUniform1f(app->uMaxDistance, app->maxDistance);
  glUniform1f(app->uMinDistance, app->minDistance);
  glUniform1f(app->uFogDensity, app->fogDensity);
  glUniform1f(app->uCameraZoom, app->cameraZoom);
  glUniform1f(app->uUnionSmoothK, app->unionSmoothK);
  glUniform1f(app->uGridSpacing, app->gridSpacing);
  glBindVertexArray(app->vao);
  glDrawArrays(GL_TRIANGLES, 0, 3);

  ImGui::Render();
  ImGui_ImplOpenGL3_RenderDrawData(ImGui::GetDrawData());

  glfwSwapBuffers(app->window);
  glfwPollEvents();
}

} // namespace

int main() {
  if (!glfwInit()) {
    std::cerr << "Failed to initialize GLFW\n";
    return EXIT_FAILURE;
  }

#ifdef __EMSCRIPTEN__
  glfwWindowHint(GLFW_CLIENT_API, GLFW_OPENGL_ES_API);
  glfwWindowHint(GLFW_CONTEXT_VERSION_MAJOR, 3);
  glfwWindowHint(GLFW_CONTEXT_VERSION_MINOR, 0);
#else
  glfwWindowHint(GLFW_CONTEXT_VERSION_MAJOR, 3);
  glfwWindowHint(GLFW_CONTEXT_VERSION_MINOR, 3);
  glfwWindowHint(GLFW_OPENGL_PROFILE, GLFW_OPENGL_CORE_PROFILE);
#ifdef __APPLE__
  glfwWindowHint(GLFW_OPENGL_FORWARD_COMPAT, GL_TRUE);
#endif
#endif

  GLFWwindow *window =
      glfwCreateWindow(kInitialWidth, kInitialHeight, "RayMarcher Web Template",
                       nullptr, nullptr);
  if (!window) {
    std::cerr << "Failed to create GLFW window\n";
    glfwTerminate();
    return EXIT_FAILURE;
  }

  glfwSetWindowAspectRatio(window, 16, 9);

  glfwMakeContextCurrent(window);
  std::cerr << "OpenGL version: " << glGetString(GL_VERSION) << '\n';

  App app;
  app.window = window;

  IMGUI_CHECKVERSION();
  ImGui::CreateContext();
  ImGuiIO &io = ImGui::GetIO();
  (void)io;
  ImGui::StyleColorsDark();

  ImGui_ImplGlfw_InitForOpenGL(window, true);
#ifdef __EMSCRIPTEN__
  ImGui_ImplOpenGL3_Init("#version 300 es");
#else
  ImGui_ImplOpenGL3_Init("#version 330 core");
#endif

  app.program = createProgram();
  if (!app.program) {
    ImGui_ImplOpenGL3_Shutdown();
    ImGui_ImplGlfw_Shutdown();
    ImGui::DestroyContext();
    glfwDestroyWindow(window);
    glfwTerminate();
    return EXIT_FAILURE;
  }

  glGenVertexArrays(1, &app.vao);
  glBindVertexArray(app.vao);

  cacheUniformLocations(&app);
  app.startTime = glfwGetTime();

#ifdef __EMSCRIPTEN__
  emscripten_set_main_loop_arg(renderFrame, &app, 0, true);
#else
  while (!glfwWindowShouldClose(window) &&
         glfwGetKey(window, GLFW_KEY_ESCAPE) != GLFW_PRESS) {
    renderFrame(&app);
  }
#endif

  ImGui_ImplOpenGL3_Shutdown();
  ImGui_ImplGlfw_Shutdown();
  ImGui::DestroyContext();

  glDeleteVertexArrays(1, &app.vao);
  glDeleteProgram(app.program);
  glfwDestroyWindow(window);
  glfwTerminate();
  return EXIT_SUCCESS;
}
