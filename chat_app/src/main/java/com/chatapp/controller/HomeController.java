package com.chatapp.controller;

import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;

/** The API host has no UI of its own; send visitors to the interactive API docs. */
@Controller
public class HomeController {
    @GetMapping("/")
    public String home() { return "redirect:/swagger-ui/index.html"; }
}
