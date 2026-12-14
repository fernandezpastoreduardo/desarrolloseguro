#!/usr/bin/env bash

lab_container_status_is_terminal() {
  case "$1" in
    exited|dead|removing) return 0 ;;
    *) return 1 ;;
  esac
}
