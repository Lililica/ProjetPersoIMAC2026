cmake_minimum_required(VERSION 3.20)
project(RayMarcherWeb LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

if(NOT EMSCRIPTEN)
    include(FetchContent)
endif()

option(USE_WEBGPU_STUB "Build the WebGPU scaffold instead of OpenGL renderer" OFF)
option(BUILD_RAYTRACER_TEMPLATE "Build the raytracer C++ template target" ON)

if(USE_WEBGPU_STUB)
    add_executable(raymarcher src/webgpu_stub.cpp)
else()
    add_executable(raymarcher src/main.cpp)
endif()

if(EMSCRIPTEN)
    if(USE_WEBGPU_STUB)
        target_link_options(raymarcher PRIVATE
            "-sUSE_GLFW=3"
            "-sUSE_WEBGPU=1"
            "-sALLOW_MEMORY_GROWTH=1"
            "-sASSERTIONS=1"
        )
    else()
        target_link_options(raymarcher PRIVATE
            "-sUSE_GLFW=3"
            "-sFULL_ES3=1"
            "-sMIN_WEBGL_VERSION=2"
            "-sMAX_WEBGL_VERSION=2"
            "-sALLOW_MEMORY_GROWTH=1"
            "-sASSERTIONS=1"
        )
    endif()
elseif(NOT USE_WEBGPU_STUB)
    find_package(OpenGL REQUIRED)
    find_package(glfw3 CONFIG QUIET)

    FetchContent_Declare(
        imgui
        GIT_REPOSITORY https://github.com/ocornut/imgui.git
        GIT_TAG v1.91.9b
    )
    FetchContent_MakeAvailable(imgui)

    if(NOT glfw3_FOUND)
        FetchContent_Declare(
            glfw
            GIT_REPOSITORY https://github.com/glfw/glfw.git
            GIT_TAG 3.4
        )
        FetchContent_MakeAvailable(glfw)
    endif()

    if(TARGET glfw)
        set(GLFW_LINK_TARGET glfw)
    elseif(TARGET glfw3::glfw)
        set(GLFW_LINK_TARGET glfw3::glfw)
    else()
        message(FATAL_ERROR "GLFW target introuvable. Installe glfw3 ou active l'acces reseau pour FetchContent.")
    endif()

    target_link_libraries(raymarcher PRIVATE ${GLFW_LINK_TARGET} OpenGL::GL)

    target_sources(raymarcher PRIVATE
        ${imgui_SOURCE_DIR}/imgui.cpp
        ${imgui_SOURCE_DIR}/imgui_draw.cpp
        ${imgui_SOURCE_DIR}/imgui_tables.cpp
        ${imgui_SOURCE_DIR}/imgui_widgets.cpp
        ${imgui_SOURCE_DIR}/imgui_demo.cpp
        ${imgui_SOURCE_DIR}/backends/imgui_impl_glfw.cpp
        ${imgui_SOURCE_DIR}/backends/imgui_impl_opengl3.cpp
    )

    target_include_directories(raymarcher PRIVATE
        ${imgui_SOURCE_DIR}
        ${imgui_SOURCE_DIR}/backends
    )

    if(BUILD_RAYTRACER_TEMPLATE)
        add_executable(raytracer_template src-raytracer/main.cpp)

        target_compile_definitions(raytracer_template PRIVATE
            RAYTRACER_SHADER_DIR="${CMAKE_CURRENT_SOURCE_DIR}/src-raytracer/shaders"
        )

        target_link_libraries(raytracer_template PRIVATE ${GLFW_LINK_TARGET} OpenGL::GL)

        target_sources(raytracer_template PRIVATE
            ${imgui_SOURCE_DIR}/imgui.cpp
            ${imgui_SOURCE_DIR}/imgui_draw.cpp
            ${imgui_SOURCE_DIR}/imgui_tables.cpp
            ${imgui_SOURCE_DIR}/imgui_widgets.cpp
            ${imgui_SOURCE_DIR}/imgui_demo.cpp
            ${imgui_SOURCE_DIR}/backends/imgui_impl_glfw.cpp
            ${imgui_SOURCE_DIR}/backends/imgui_impl_opengl3.cpp
        )

        target_include_directories(raytracer_template PRIVATE
            ${imgui_SOURCE_DIR}
            ${imgui_SOURCE_DIR}/backends
        )
    endif()

    if(EMSCRIPTEN)
        target_compile_definitions(raymarcher PRIVATE IMGUI_IMPL_OPENGL_ES3)
    endif()
endif()
